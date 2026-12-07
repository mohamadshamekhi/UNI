import { Injectable, OnModuleInit } from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { requestContext } from '../../common/context/request-context.js';
import { AppError } from '../../common/errors/app-error.js';
import { DbService, type Executor } from '../../database/db.service.js';
import {
  eventApplications,
  eventCalls,
  events,
  memberships,
  users,
  type ApplicationStatus,
  type EventCallKind,
} from '../../database/schema.js';
import { AclService } from '../acl/acl.service.js';
import { AuditService } from '../audit/audit.service.js';
import { FilesService } from '../files/files.service.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { formFieldSchema } from '../workflow/definition.js';
import { validateForm } from '../workflow/forms.js';

/**
 * EVT-16 — the calls of a conference. The organiser opens a call (sponsorship, a booth, a
 * workshop proposal, a seat on the review committee), with its own questions and, where money
 * is involved, a price. People apply from the conference site; the organiser answers, and an
 * approved application that costs something turns into a payment link.
 */

const KINDS = ['sponsor', 'booth', 'workshop', 'committee', 'media', 'other'] as const;
const formSchema = z.array(formFieldSchema).max(20);
const PAY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export const callSchema = z
  .object({
    kind: z.enum(KINDS),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(4000).nullish(),
    form: formSchema.default([]),
    feeAmount: z.number().int().min(0).max(100_000_000_000).nullish(),
    opensAt: z.string().datetime({ offset: true }).nullish(),
    closesAt: z.string().datetime({ offset: true }).nullish(),
    capacity: z.number().int().min(1).max(10_000).nullish(),
    asksOrg: z.boolean().default(false),
    active: z.boolean().default(true),
    sort: z.number().int().min(0).max(999).default(0),
  })
  .strict()
  .refine((v) => !v.opensAt || !v.closesAt || new Date(v.closesAt) > new Date(v.opensAt), { path: ['closesAt'] });

export const applySchema = z
  .object({
    orgName: z.string().trim().min(2).max(200).nullish(),
    contactName: z.string().trim().min(2).max(200).nullish(),
    contactPhone: z.string().trim().max(20).nullish(),
    contactEmail: z.string().trim().email().max(200).nullish(),
    answers: z.record(z.string(), z.unknown()).default({}),
    files: z.array(z.string().uuid()).max(10).default([]),
  })
  .strict();

export const decisionSchema = z
  .object({
    action: z.enum(['approve', 'reject', 'needs_fix']),
    note: z.string().trim().max(2000).nullish(),
    internalNote: z.string().trim().max(2000).nullish(),
    /** overrides the call's price for this one applicant (a negotiated sponsorship) */
    amount: z.number().int().min(0).max(100_000_000_000).nullish(),
  })
  .strict();

/** A tracking code people can read out on the phone. */
const trackingCode = () => `C-${randomBytes(4).toString('hex').toUpperCase()}`;

@Injectable()
export class CallsService implements OnModuleInit {
  constructor(
    private readonly db: DbService,
    private readonly acl: AclService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly outbox: OutboxService,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit() {
    // the attachments of an application belong to its applicant and to whoever runs the event
    this.files.registerAccessResolver('event_application', async (file) => {
      const ctx = requestContext.find();
      if (!ctx?.userId) return false;
      return this.db.run(async (tx) => {
        const [a] = await tx.select().from(eventApplications).where(eq(eventApplications.id, file.linkedId!)).limit(1);
        if (!a) return false;
        if (a.userId === ctx.userId) return true;
        const [e] = await tx.select().from(events).where(eq(events.id, a.eventId)).limit(1);
        return !!e && (await this.acl.has('event.manage', { unitId: e.organizerUnitId }));
      });
    });

    // an approved application that had to be paid for is settled by the gateway
    this.outbox.on('payment.succeeded', async ({ tenantId, payload }) => {
      if (!tenantId || payload.refType !== 'event_application') return;
      await this.db.background(tenantId, 'event.application.payment', async (tx) => {
        await tx
          .update(eventApplications)
          .set({ status: 'paid', updatedAt: new Date() })
          .where(and(eq(eventApplications.id, payload.refId as string), eq(eventApplications.status, 'awaiting_payment')));
      });
    });
  }

  private me() {
    const ctx = requestContext.get();
    if (!ctx.userId) throw new AppError('UNAUTHENTICATED');
    return { userId: ctx.userId, membershipId: ctx.membershipId ?? null, tenantId: ctx.tenant!.id };
  }

  private async loadEvent(tx: Executor, eventId: string) {
    const [e] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
    if (!e) throw new AppError('NOT_FOUND');
    return e;
  }

  private async assertManage(unitId: string | null) {
    if (!(await this.acl.has('event.manage', { unitId }))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
  }

  private open(c: typeof eventCalls.$inferSelect, at = new Date()) {
    return c.active && (!c.opensAt || c.opensAt <= at) && (!c.closesAt || c.closesAt > at);
  }

  // ── the organiser's side ─────────────────────────────────────────────────

  /** Every call of the event, closed ones included, each with how many applied. */
  async calls(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const rows = await tx.select().from(eventCalls).where(eq(eventCalls.eventId, eventId)).orderBy(asc(eventCalls.sort), asc(eventCalls.createdAt));
      const counts = new Map(
        (
          await tx.execute<{ call_id: string; n: number; approved: number }>(
            sql`select call_id,
                       count(*)::int as n,
                       count(*) filter (where status in ('approved', 'awaiting_payment', 'paid'))::int as approved
                  from event_applications where event_id = ${eventId} group by call_id`,
          )
        ).rows.map((r) => [r.call_id, { count: r.n, approved: r.approved }] as const),
      );
      return rows.map((c) => ({ ...c, open: this.open(c), ...(counts.get(c.id) ?? { count: 0, approved: 0 }) }));
    });
  }

  async saveCall(eventId: string, input: unknown, callId?: string) {
    const parsed = callSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    const v = parsed.data;
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const values = {
        tenantId: e.tenantId,
        eventId: e.id,
        kind: v.kind as EventCallKind,
        title: v.title,
        description: v.description ?? null,
        form: v.form,
        feeAmount: v.feeAmount ?? null,
        opensAt: v.opensAt ? new Date(v.opensAt) : null,
        closesAt: v.closesAt ? new Date(v.closesAt) : null,
        capacity: v.capacity ?? null,
        asksOrg: v.asksOrg,
        active: v.active,
        sort: v.sort,
      };
      const [row] = callId
        ? await tx
            .update(eventCalls)
            .set({ ...values, updatedAt: new Date() })
            .where(and(eq(eventCalls.id, callId), eq(eventCalls.eventId, e.id)))
            .returning()
        : await tx.insert(eventCalls).values(values).returning();
      if (!row) throw new AppError('NOT_FOUND');
      await this.audit.record({
        action: callId ? 'event.call_form.updated' : 'event.call_form.created',
        targetType: 'event',
        targetId: e.id,
        after: { callId: row.id, kind: row.kind, title: row.title },
      });
      return { ...row, open: this.open(row), count: 0, approved: 0 };
    });
  }

  async removeCall(eventId: string, callId: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const [c] = await tx.select().from(eventCalls).where(and(eq(eventCalls.id, callId), eq(eventCalls.eventId, e.id))).limit(1);
      if (!c) throw new AppError('NOT_FOUND');
      const [{ n }] = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from event_applications where call_id = ${c.id}`)).rows as [{ n: number }];
      if (n > 0) throw new AppError('EVENT_CALL_IN_USE', { applications: n });
      await tx.delete(eventCalls).where(eq(eventCalls.id, c.id));
      await this.audit.record({ action: 'event.call_form.removed', targetType: 'event', targetId: e.id, before: { callId: c.id, title: c.title } });
      return { id: c.id, status: 'deleted' as const };
    });
  }

  /** The applications of one event, newest first, with who sent each one. */
  async applications(eventId: string, q: { callId?: string; status?: ApplicationStatus }) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const rows = await tx
        .select({
          a: eventApplications,
          callTitle: eventCalls.title,
          callKind: eventCalls.kind,
          applicant: users.fullName,
          mobile: users.mobile,
        })
        .from(eventApplications)
        .innerJoin(eventCalls, eq(eventCalls.id, eventApplications.callId))
        .leftJoin(users, eq(users.id, eventApplications.userId))
        .where(
          and(
            eq(eventApplications.eventId, eventId),
            q.callId ? eq(eventApplications.callId, q.callId) : undefined,
            q.status ? eq(eventApplications.status, q.status) : undefined,
          ),
        )
        .orderBy(desc(eventApplications.createdAt))
        .limit(500);
      return rows.map((r) => ({ ...r.a, callTitle: r.callTitle, callKind: r.callKind, applicant: r.applicant, mobile: r.mobile }));
    });
  }

  /** Approve (and price), send back for a fix, or reject one application. */
  async decide(applicationId: string, input: unknown) {
    const parsed = decisionSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    const v = parsed.data;
    const me = this.me();
    return this.db.run(async (tx) => {
      const [a] = await tx.select().from(eventApplications).where(eq(eventApplications.id, applicationId)).limit(1);
      if (!a) throw new AppError('NOT_FOUND');
      const e = await this.loadEvent(tx, a.eventId);
      await this.assertManage(e.organizerUnitId);
      if (a.status === 'cancelled') throw new AppError('INVALID_STATE_TRANSITION', { reason: 'cancelled' });
      const [c] = await tx.select().from(eventCalls).where(eq(eventCalls.id, a.callId)).limit(1);

      let status: ApplicationStatus = a.status;
      let paymentId = a.paymentRequestId;
      let amount = a.amount;
      if (v.action === 'reject') status = 'rejected';
      else if (v.action === 'needs_fix') status = 'needs_fix';
      else {
        // capacity is counted inside the same transaction, so two approvals cannot overfill it
        if (c?.capacity) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${c.id}))`);
          const [{ n }] = (
            await tx.execute<{ n: number }>(
              sql`select count(*)::int as n from event_applications
                   where call_id = ${c.id} and id <> ${a.id} and status in ('approved', 'awaiting_payment', 'paid')`,
            )
          ).rows as [{ n: number }];
          if (n >= c.capacity) throw new AppError('EVENT_CALL_FULL', { capacity: c.capacity });
        }
        amount = v.amount ?? c?.feeAmount ?? null;
        if (amount && amount > 0 && a.status !== 'paid') {
          const pr = await this.payments.createRequest(tx, e.tenantId, {
            serviceKey: `event_call:${a.callId}`,
            amount,
            title: `${c?.title ?? 'درخواست'} — «${e.title}»`,
            payerUserId: a.userId,
            payerMembershipId: a.membershipId,
            refType: 'event_application',
            refId: a.id,
            expiresAt: new Date(Date.now() + PAY_WINDOW_MS),
            idempotencyKey: `event_application:${a.id}`,
          });
          paymentId = pr.id;
          status = 'awaiting_payment';
        } else status = a.status === 'paid' ? 'paid' : 'approved';
      }

      const [row] = await tx
        .update(eventApplications)
        .set({
          status,
          note: v.note ?? a.note,
          internalNote: v.internalNote ?? a.internalNote,
          amount,
          paymentRequestId: paymentId,
          decidedBy: me.userId,
          decidedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(eventApplications.id, a.id))
        .returning();
      await this.audit.record({
        action: 'event.application.decided',
        targetType: 'event',
        targetId: e.id,
        before: { status: a.status },
        after: { applicationId: a.id, status },
        reason: v.note ?? undefined,
      });
      await this.outbox.emit(
        'event.application.decided',
        { eventId: e.id, applicationId: a.id, status },
        `event.application.decided:${a.id}:${Date.now()}`,
        e.tenantId,
        tx,
      );
      return row!;
    });
  }

  // ── the applicant's side ─────────────────────────────────────────────────

  /** The calls a visitor of the conference page may answer right now. */
  async publicCalls(eventId: string) {
    const ctx = requestContext.get();
    return this.db.sys.transaction(async (tx) => {
      const [e] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
      if (!e) throw new AppError('NOT_FOUND');
      const rows = await tx.select().from(eventCalls).where(and(eq(eventCalls.eventId, eventId), eq(eventCalls.active, true))).orderBy(asc(eventCalls.sort));
      const mine = ctx.userId
        ? await tx.select().from(eventApplications).where(and(eq(eventApplications.eventId, eventId), eq(eventApplications.userId, ctx.userId)))
        : [];
      return rows
        .filter((c) => this.open(c))
        .map((c) => {
          const m = mine.find((x) => x.callId === c.id && x.status !== 'cancelled' && x.status !== 'rejected');
          return {
            id: c.id,
            kind: c.kind,
            title: c.title,
            description: c.description,
            form: c.form,
            feeAmount: c.feeAmount,
            closesAt: c.closesAt,
            asksOrg: c.asksOrg,
            mine: m ? { id: m.id, status: m.status, code: m.code, note: m.note, paymentId: m.paymentRequestId, amount: m.amount } : null,
          };
        });
    });
  }

  /** Someone applies to a call of the conference. */
  async apply(callId: string, input: unknown) {
    const parsed = applySchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    const v = parsed.data;
    const me = this.me();
    const [c] = await this.db.sys.select().from(eventCalls).where(eq(eventCalls.id, callId)).limit(1);
    if (!c) throw new AppError('NOT_FOUND');
    if (!this.open(c)) throw new AppError('EVENT_CALL_CLOSED');
    if (c.asksOrg && !v.orgName) throw new AppError('VALIDATION_FAILED', { field: 'orgName' });
    const form = formSchema.parse(c.form);
    const values = form.length ? validateForm(form, v.answers) : { public: v.answers, internal: {} };

    const row = await this.db.withTenant(c.tenantId, async (tx) => {
      const [existing] = await tx
        .select()
        .from(eventApplications)
        .where(
          and(
            eq(eventApplications.callId, c.id),
            eq(eventApplications.userId, me.userId),
            sql`${eventApplications.status} not in ('rejected', 'cancelled')`,
          ),
        )
        .limit(1);
      // a call sent back for a fix is answered again on the same application
      if (existing && existing.status !== 'needs_fix') return { ...existing, duplicate: true as const };
      const membershipId = existing?.membershipId ?? (await this.membershipOf(tx, me.userId, c.tenantId));
      const patch = {
        orgName: v.orgName ?? null,
        contactName: v.contactName ?? null,
        contactPhone: v.contactPhone ?? null,
        contactEmail: v.contactEmail ?? null,
        answers: values.public,
        status: 'submitted' as ApplicationStatus,
        updatedAt: new Date(),
      };
      const [saved] = existing
        ? await tx.update(eventApplications).set(patch).where(eq(eventApplications.id, existing.id)).returning()
        : await tx
            .insert(eventApplications)
            .values({ tenantId: c.tenantId, callId: c.id, eventId: c.eventId, userId: me.userId, membershipId, code: trackingCode(), ...patch })
            .returning();
      return { ...saved!, duplicate: false as const };
    });

    if (v.files.length && !row.duplicate) await this.files.link(v.files, 'event_application', row.id, { userId: me.userId });
    if (!row.duplicate)
      await this.outbox.emit('event.application.submitted', { eventId: c.eventId, applicationId: row.id }, `event.application.submitted:${row.id}:${Date.now()}`, c.tenantId);
    return row;
  }

  private async membershipOf(tx: Executor, userId: string, tenantId: string) {
    const [m] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId), inArray(memberships.status, ['active'])))
      .limit(1);
    return m?.id ?? null;
  }

  /** Everything I have applied for, across the conferences I can see. */
  async mine() {
    const me = this.me();
    const rows = await this.db.sys
      .select({ a: eventApplications, callTitle: eventCalls.title, callKind: eventCalls.kind, eventTitle: events.title })
      .from(eventApplications)
      .innerJoin(eventCalls, eq(eventCalls.id, eventApplications.callId))
      .innerJoin(events, eq(events.id, eventApplications.eventId))
      .where(eq(eventApplications.userId, me.userId))
      .orderBy(desc(eventApplications.createdAt))
      .limit(200);
    return rows.map((r) => ({
      id: r.a.id,
      eventId: r.a.eventId,
      eventTitle: r.eventTitle,
      callTitle: r.callTitle,
      callKind: r.callKind,
      code: r.a.code,
      status: r.a.status,
      note: r.a.note,
      amount: r.a.amount,
      paymentId: r.a.paymentRequestId,
      createdAt: r.a.createdAt,
    }));
  }

  /** The applicant takes their own application back. */
  async cancel(applicationId: string) {
    const me = this.me();
    const [a] = await this.db.sys.select().from(eventApplications).where(eq(eventApplications.id, applicationId)).limit(1);
    if (!a || a.userId !== me.userId) throw new AppError('NOT_FOUND');
    if (a.status === 'paid') throw new AppError('INVALID_STATE_TRANSITION', { reason: 'paid' });
    return this.db.withTenant(a.tenantId, async (tx) => {
      const [row] = await tx
        .update(eventApplications)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(eq(eventApplications.id, a.id))
        .returning();
      return row!;
    });
  }
}
