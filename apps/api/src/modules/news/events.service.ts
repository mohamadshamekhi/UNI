import { Injectable, OnModuleInit } from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { requestContext } from '../../common/context/request-context.js';
import { AppError } from '../../common/errors/app-error.js';
import { DbService, type Executor } from '../../database/db.service.js';
import {
  eventAddons,
  eventCheckins,
  eventCompanions,
  eventDays,
  eventDiscounts,
  eventRegistrations,
  eventSessions,
  eventTickets,
  eventWorkshops,
  events,
  feeSchedules,
  fileObjects,
  type PaperFlow,
  memberships,
  registrationItems,
  tenants,
  users,
  type EventStatus,
  type RegistrationItemRef,
  type RegistrationRule,
  type RegistrationStatus,
  type PaperFileRules,
} from '../../database/schema.js';
import { AclService } from '../acl/acl.service.js';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { formFieldSchema } from '../workflow/definition.js';
import { validateForm } from '../workflow/forms.js';
import { pgArray } from './audience.js';
import { cleanPage, normalizePage, pageFileIds, pageSchema } from './event-page.js';
import {
  addonSchema,
  basketSchema,
  daysSchema,
  discountOff,
  discountSchema,
  normalizeCode,
  onSale,
  ticketSchema,
  workshopSchema,
  type BasketInput,
  type DiscountInput,
  type TicketInput,
} from './event-tickets.js';
import { cleanHtml } from './html.js';

type EventRow = typeof events.$inferSelect;
const ACTIVE: RegistrationStatus[] = ['registered', 'pending', 'approved'];
/** statuses that hold a seat (a registration waiting for its payment keeps its place) */
const HOLDING: RegistrationStatus[] = [...ACTIVE, 'awaiting_payment'];
/** time a paid registration has to pay before its seat is released */
const PAY_WINDOW_MS = 48 * 3_600_000;
const formSchema = z.array(formFieldSchema).max(20);
/** who may submit to a call for papers: members of the organising university, by unit or role */
const flowSchema = z
  .object({
    screening: z.boolean().default(true),
    finalVersion: z.object({ enabled: z.boolean(), days: z.number().int().min(1).max(90).default(14) }).default({ enabled: false, days: 14 }),
    fee: z.object({ enabled: z.boolean(), amount: z.number().int().min(1000).max(100_000_000_000).nullable().default(null) }).default({ enabled: false, amount: null }),
    presentation: z.boolean().default(false),
    autoRegister: z.boolean().default(false),
  })
  .strict()
  .refine((f) => !f.fee.enabled || !!f.fee.amount, { message: 'fee amount required', path: ['fee', 'amount'] });
const paperRuleSchema = z
  .object({
    members: z.boolean().optional(),
    anyone: z.boolean().optional(),
    roles: z.array(z.string().max(60)).max(20).optional(),
    units: z.array(z.object({ id: z.string().uuid(), tree: z.boolean().optional() })).max(20).optional(),
  })
  .strict();
const ruleSchema = z
  .object({
    members: z.boolean().optional(),
    authenticated: z.boolean().optional(),
    roles: z.array(z.string().max(60)).max(20).optional(),
    units: z.array(z.object({ id: z.string().uuid(), tree: z.boolean().optional() })).max(20).optional(),
    tenants: z.array(z.string().uuid()).max(50).optional(),
  })
  .strict();

export interface EventInput {
  title: string;
  /** companions (EVT-11) */
  companionsEnabled?: boolean;
  forumEnabled?: boolean;
  forumWriters?: 'registered' | 'members';
  companionFee?: number;
  companionMax?: number;
  descriptionHtml?: string;
  category?: string;
  organizer?: string;
  organizerUnitId?: string | null;
  startsAt: string;
  endsAt: string;
  location?: string;
  onlineUrl?: string;
  coverFileId?: string | null;
  visibility: 'own_tenant' | 'selected_tenants' | 'public';
  visibleTenantIds?: string[];
  registrationRule: RegistrationRule;
  capacity?: number | null;
  waitlist?: boolean;
  registrationDeadline?: string | null;
  requiresApproval?: boolean;
  allowCancel?: boolean;
  form?: unknown[];
  newsPostId?: string | null;
  feeAmount?: number | null;
  paperTrackId?: string | null;
  paperDeadline?: string | null;
  paperRule?: RegistrationRule | null;
  paperFlow?: PaperFlow | null;
  page?: unknown;
}

const code = () => randomBytes(5).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g, 'X').slice(0, 8);

/**
 * Events (section 11): visibility, registration rule and (later) paper submission are three
 * independent rules (EVT-02). Events can be shown to other universities; their registrations always
 * live in the organising tenant.
 */
@Injectable()
export class EventsService implements OnModuleInit {
  constructor(
    private readonly db: DbService,
    private readonly acl: AclService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly payments: PaymentsService,
  ) {}

  /** Paid events (EVT/PAY): the payment result confirms or releases the seat. */
  onModuleInit() {
    this.outbox.on('payment.succeeded', async ({ tenantId, payload }) => {
      if (!tenantId || payload.refType !== 'event_registration') return;
      await this.db.background(tenantId, 'event.payment', async (tx) => {
        const [r] = await tx.select().from(eventRegistrations).where(eq(eventRegistrations.id, payload.refId as string)).limit(1);
        if (!r || r.status !== 'awaiting_payment') return;
        const e = await this.load(tx, r.eventId);
        const status: RegistrationStatus = e.requiresApproval ? 'pending' : 'registered';
        await tx.update(eventRegistrations).set({ status }).where(eq(eventRegistrations.id, r.id));
        await this.outbox.emit('event.registered', { eventId: e.id, registrationId: r.id, status }, `event.registered:${r.id}:paid`, tenantId, tx);
      });
    });
    this.outbox.on('payment.cancelled', async ({ tenantId, payload }) => {
      if (!tenantId || payload.refType !== 'event_registration') return;
      await this.db.background(tenantId, 'event.payment', async (tx) => {
        const [r] = await tx.select().from(eventRegistrations).where(eq(eventRegistrations.id, payload.refId as string)).limit(1);
        if (!r || r.status !== 'awaiting_payment') return;
        const e = await this.load(tx, r.eventId);
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${e.id}))`);
        await tx.update(eventRegistrations).set({ status: 'cancelled', cancelledAt: new Date() }).where(eq(eventRegistrations.id, r.id));
        await this.promote(tx, e);
      });
    });
  }

  /** Paid registration: creates its payment request (amount from the event's tariff). */
  private async requestPayment(tx: Executor, e: EventRow, registrationId: string, userId: string, membershipId: string | null, basket?: { ticketId: string | null; total: number }) {
    const deadline = e.registrationDeadline && e.registrationDeadline.getTime() < Date.now() + PAY_WINDOW_MS ? e.registrationDeadline : new Date(Date.now() + PAY_WINDOW_MS);
    const pr = await this.payments.createRequest(tx, e.tenantId, {
      serviceKey: basket?.ticketId ? `ticket:${basket.ticketId}` : `event:${e.id}`,
      ...(basket ? { amount: basket.total } : {}),
      title: `ثبت‌نام «${e.title}»`,
      payerUserId: userId,
      payerMembershipId: membershipId,
      refType: 'event_registration',
      refId: registrationId,
      expiresAt: deadline,
      idempotencyKey: `event_registration:${registrationId}`,
    });
    await tx.update(eventRegistrations).set({ paymentRequestId: pr.id }).where(eq(eventRegistrations.id, registrationId));
    return pr.id;
  }

  /** A call for papers needs an active track of the same university (EVT-11). */
  private async checkTrack(tx: Executor, trackId: string | null | undefined) {
    if (!trackId) return;
    const r = await tx.execute(sql`select 1 from paper_tracks where id = ${trackId} and active`);
    if (!r.rows.length) throw new AppError('VALIDATION_FAILED', { field: 'paperTrackId' });
  }

  /** The event's price is a versioned tariff `event:<id>` (PAY-10); the organiser sets it with the event. */
  private async syncFee(tx: Executor, e: EventRow, amount: number | null | undefined) {
    if (amount === undefined || amount === null) return;
    const current = await this.payments.currentFee(tx, `event:${e.id}`);
    if (current?.amount === amount) return;
    const [{ v }] = (await tx.execute<{ v: number }>(sql`select coalesce(max(version), 0)::int + 1 as v from fee_schedules where service_key = ${`event:${e.id}`}`)).rows as [{ v: number }];
    await tx.insert(feeSchedules).values({ tenantId: e.tenantId, serviceKey: `event:${e.id}`, title: `ثبت‌نام «${e.title}»`, amount, version: v, createdBy: requestContext.get().userId });
  }

  private me() {
    const ctx = requestContext.get();
    if (!ctx.userId) throw new AppError('UNAUTHENTICATED');
    return { userId: ctx.userId, membershipId: ctx.membershipStatus === 'active' ? (ctx.membershipId ?? null) : null, tenantId: ctx.tenant!.id };
  }

  private async assertManage(unitId: string | null) {
    if (!(await this.acl.has('event.manage', { unitId }))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
  }

  private fields(input: Partial<EventInput>) {
    const form = input.form !== undefined ? formSchema.safeParse(input.form) : null;
    if (form && !form.success) throw new AppError('VALIDATION_FAILED', { field: 'form' });
    if (input.startsAt && input.endsAt && new Date(input.endsAt) < new Date(input.startsAt)) throw new AppError('VALIDATION_FAILED', { field: 'endsAt' });
    const paperRule = input.paperRule ? paperRuleSchema.safeParse(input.paperRule) : null;
    const paperFlow = input.paperFlow ? flowSchema.safeParse(input.paperFlow) : null;
    if (paperFlow && !paperFlow.success) throw new AppError('VALIDATION_FAILED', { field: 'paperFlow' });
    if (paperRule && !paperRule.success) throw new AppError('VALIDATION_FAILED', { field: 'paperRule' });
    const parsedRule = input.registrationRule ? ruleSchema.safeParse(input.registrationRule) : null;
    if (parsedRule && !parsedRule.success) throw new AppError('VALIDATION_FAILED', { field: 'registrationRule' });
    const rule = parsedRule?.data;
    const page = input.page !== undefined && input.page !== null ? pageSchema.safeParse(input.page) : null;
    if (page && !page.success) throw new AppError('VALIDATION_FAILED', { field: 'page' });
    if (rule && !Object.values(rule).some((v) => (Array.isArray(v) ? v.length : !!v))) throw new AppError('VALIDATION_FAILED', { field: 'registrationRule' });
    return {
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.descriptionHtml !== undefined ? { descriptionHtml: cleanHtml(input.descriptionHtml) } : {}),
      ...(input.category !== undefined ? { category: input.category.trim() || null } : {}),
      ...(input.organizer !== undefined ? { organizer: input.organizer.trim() || null } : {}),
      ...(input.organizerUnitId !== undefined ? { organizerUnitId: input.organizerUnitId } : {}),
      ...(input.startsAt ? { startsAt: new Date(input.startsAt) } : {}),
      ...(input.endsAt ? { endsAt: new Date(input.endsAt) } : {}),
      ...(input.location !== undefined ? { location: input.location.trim() || null } : {}),
      ...(input.onlineUrl !== undefined ? { onlineUrl: input.onlineUrl.trim() || null } : {}),
      ...(input.coverFileId !== undefined ? { coverFileId: input.coverFileId } : {}),
      ...(input.visibility ? { visibility: input.visibility } : {}),
      ...(input.visibleTenantIds ? { visibleTenantIds: [...new Set(input.visibleTenantIds)].slice(0, 50) } : {}),
      ...(rule ? { registrationRule: rule } : {}),
      ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
      ...(input.waitlist !== undefined ? { waitlist: input.waitlist } : {}),
      ...(input.registrationDeadline !== undefined ? { registrationDeadline: input.registrationDeadline ? new Date(input.registrationDeadline) : null } : {}),
      ...(input.requiresApproval !== undefined ? { requiresApproval: input.requiresApproval } : {}),
      ...(input.allowCancel !== undefined ? { allowCancel: input.allowCancel } : {}),
      ...(form ? { form: form.data } : {}),
      ...(input.newsPostId !== undefined ? { newsPostId: input.newsPostId } : {}),
      ...(input.feeAmount !== undefined ? { feeAmount: input.feeAmount } : {}),
      ...(input.companionsEnabled !== undefined ? { companionsEnabled: input.companionsEnabled } : {}),
      ...(input.forumEnabled !== undefined ? { forumEnabled: input.forumEnabled } : {}),
      ...(input.forumWriters !== undefined ? { forumWriters: input.forumWriters } : {}),
      ...(input.companionFee !== undefined ? { companionFee: Math.max(0, input.companionFee) } : {}),
      ...(input.companionMax !== undefined ? { companionMax: Math.min(10, Math.max(1, input.companionMax)) } : {}),
      ...(input.paperTrackId !== undefined ? { paperTrackId: input.paperTrackId } : {}),
      ...(input.paperDeadline !== undefined ? { paperDeadline: input.paperDeadline ? new Date(input.paperDeadline) : null } : {}),
      ...(input.paperRule !== undefined ? { paperRule: paperRule?.data ?? null } : {}),
      ...(input.paperFlow !== undefined ? { paperFlow: paperFlow?.data ?? null } : {}),
      ...(input.page !== undefined ? { page: page ? normalizePage(cleanPage(page.data)) : null } : {}),
    };
  }

  // ── organisers ─────────────────────────────────────────────────────────

  async create(input: EventInput) {
    await this.assertManage(input.organizerUnitId ?? null);
    const ctx = requestContext.get();
    const f = this.fields(input);
    const [e] = await this.db.run(async (tx) => {
      await this.checkTrack(tx, input.paperTrackId);
      await this.assertPageFiles(tx, ctx.tenant!.id, f.page);
      const rows = await tx
        .insert(events)
        .values({
          tenantId: ctx.tenant!.id,
          title: f.title!,
          startsAt: f.startsAt!,
          endsAt: f.endsAt!,
          visibility: f.visibility!,
          registrationRule: f.registrationRule!,
          ...f,
          // a call for papers waits for the university admin's approval
          paperCallStatus: input.paperTrackId ? 'pending' : 'none',
          createdBy: ctx.userId,
        })
        .returning();
      await this.syncFee(tx, rows[0]!, input.feeAmount);
      await this.syncPaperFee(tx, rows[0]!);
      if (input.paperTrackId) await this.outbox.emit('event.call.pending', { eventId: rows[0]!.id }, `event.call.pending:${rows[0]!.id}:${Date.now()}`, ctx.tenant!.id, tx);
      return rows;
    });
    await this.audit.record({ action: 'event.created', targetType: 'event', targetId: e!.id, after: { title: e!.title } });
    return e!;
  }

  private async load(tx: Executor, id: string): Promise<EventRow> {
    const [e] = await tx.select().from(events).where(eq(events.id, id)).limit(1);
    if (!e) throw new AppError('NOT_FOUND');
    return e;
  }

  async update(id: string, input: Partial<EventInput>) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, id);
      await this.assertManage(e.organizerUnitId);
      if (input.organizerUnitId !== undefined && input.organizerUnitId !== e.organizerUnitId) await this.assertManage(input.organizerUnitId ?? null);
      if (e.status === 'cancelled' || e.status === 'held') throw new AppError('INVALID_STATE_TRANSITION');
      if (input.paperTrackId !== undefined && input.paperTrackId !== e.paperTrackId) await this.checkTrack(tx, input.paperTrackId);
      const f = this.fields(input);
      await this.assertPageFiles(tx, e.tenantId, f.page);
      const callStatus = await this.nextCallStatus(tx, e, f);
      const [u] = await tx
        .update(events)
        .set({ ...f, ...(callStatus ? { paperCallStatus: callStatus, ...(callStatus === 'pending' || callStatus === 'none' ? { paperCallNote: null, paperCallDecidedBy: null, paperCallDecidedAt: null } : {}) } : {}), updatedAt: new Date() })
        .where(eq(events.id, id))
        .returning();
      await this.syncFee(tx, u!, input.feeAmount);
      await this.syncPaperFee(tx, u!);
      if (callStatus === 'pending') await this.outbox.emit('event.call.pending', { eventId: id }, `event.call.pending:${id}:${Date.now()}`, e.tenantId, tx);
      return u!;
    });
  }

  /** Page images must be this university's public (non-confidential) uploads. */
  private async assertPageFiles(tx: Executor, tenantId: string, page: EventInput['page'] | null | undefined) {
    const ids = [...new Set(pageFileIds(page as Parameters<typeof pageFileIds>[0]))];
    if (!ids.length) return;
    const rows = await tx.select({ id: fileObjects.id }).from(fileObjects).where(and(inArray(fileObjects.id, ids), eq(fileObjects.tenantId, tenantId), eq(fileObjects.isConfidential, false)));
    if (rows.length !== ids.length) throw new AppError('VALIDATION_FAILED', { field: 'page' });
  }

  /**
   * Call-for-papers status after an edit. Changing the track, rule or flow sends the call back to
   * the approver; once papers exist those are locked (the deadline may still move).
   */
  private async nextCallStatus(tx: Executor, e: EventRow, f: Partial<EventRow>): Promise<EventRow['paperCallStatus'] | null> {
    if (f.paperTrackId === null) {
      if (e.paperTrackId && (await this.paperCount(tx, e.id))) throw new AppError('CALL_FOR_PAPERS_LOCKED');
      return 'none';
    }
    const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    const changed =
      (f.paperTrackId !== undefined && f.paperTrackId !== e.paperTrackId) ||
      (f.paperRule !== undefined && !same(f.paperRule, e.paperRule)) ||
      (f.paperFlow !== undefined && !same(f.paperFlow, e.paperFlow));
    if (!changed) return null;
    if (await this.paperCount(tx, e.id)) throw new AppError('CALL_FOR_PAPERS_LOCKED');
    return (f.paperTrackId ?? e.paperTrackId) ? 'pending' : 'none';
  }

  private async paperCount(tx: Executor, eventId: string) {
    const [{ n }] = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from papers where event_id = ${eventId} and status <> 'draft'`)).rows as [{ n: number }];
    return n;
  }

  /** The paper fee of a call is the versioned tariff `paper:<event id>` (PAY-10). */
  private async syncPaperFee(tx: Executor, e: EventRow) {
    const amount = e.paperFlow?.fee.enabled ? e.paperFlow.fee.amount : null;
    if (!amount) return;
    const key = `paper:${e.id}`;
    const current = await this.payments.currentFee(tx, key);
    if (current?.amount === amount) return;
    const [{ v }] = (await tx.execute<{ v: number }>(sql`select coalesce(max(version), 0)::int + 1 as v from fee_schedules where service_key = ${key}`)).rows as [{ v: number }];
    await tx.insert(feeSchedules).values({ tenantId: e.tenantId, serviceKey: key, title: `هزینه مقاله «${e.title}»`, amount, version: v, createdBy: requestContext.get().userId });
  }

  /** The university admin approves or rejects a proposed call for papers. */
  async decideCall(id: string, approve: boolean, note?: string) {
    await this.acl.assert('event.approve_call');
    const ctx = requestContext.get();
    const e = await this.db.run(async (tx) => {
      const e = await this.load(tx, id);
      if (e.paperCallStatus !== 'pending') throw new AppError('INVALID_STATE_TRANSITION', { from: e.paperCallStatus });
      const [u] = await tx
        .update(events)
        .set({ paperCallStatus: approve ? 'approved' : 'rejected', paperCallNote: note?.trim() || null, paperCallDecidedBy: ctx.userId, paperCallDecidedAt: new Date(), updatedAt: new Date() })
        .where(eq(events.id, id))
        .returning();
      await this.outbox.emit('event.call.decided', { eventId: id, approved: approve }, `event.call.decided:${id}:${Date.now()}`, e.tenantId, tx);
      return u!;
    });
    await this.audit.record({ action: approve ? 'event.call.approved' : 'event.call.rejected', targetType: 'event', targetId: id, reason: note });
    return e;
  }

  /** The organiser sends a rejected call back for approval (after fixing what the note asked). */
  async resubmitCall(id: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, id);
      await this.assertManage(e.organizerUnitId);
      if (e.paperCallStatus !== 'rejected' || !e.paperTrackId) throw new AppError('INVALID_STATE_TRANSITION', { from: e.paperCallStatus });
      const [u] = await tx.update(events).set({ paperCallStatus: 'pending', updatedAt: new Date() }).where(eq(events.id, id)).returning();
      await this.outbox.emit('event.call.pending', { eventId: id }, `event.call.pending:${id}:${Date.now()}`, e.tenantId, tx);
      return u!;
    });
  }

  /** Calls waiting for approval (approvers' queue). */
  async pendingCalls() {
    await this.acl.assert('event.approve_call');
    return this.db.run(async (tx) =>
      (
        await tx.execute(sql`
          select e.id, e.title, e.starts_at, e.paper_deadline, e.paper_flow, e.paper_rule, t.name_fa as track_name, t.review_mode, u.full_name as organizer_name, ou.name_fa as unit_name, e.updated_at
          from events e left join paper_tracks t on t.id = e.paper_track_id left join users u on u.id = e.created_by left join org_units ou on ou.id = e.organizer_unit_id
          where e.paper_call_status = 'pending' order by e.updated_at asc`)
      ).rows,
    );
  }

  /** EVT-08 status moves; cancelling tells every active registrant. */
  async setStatus(id: string, status: EventStatus, reason?: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, id);
      await this.assertManage(e.organizerUnitId);
      const allowed: Record<EventStatus, EventStatus[]> = {
        draft: [],
        published: ['draft', 'registration_closed'],
        registration_open: ['draft', 'published', 'registration_closed'],
        registration_closed: ['registration_open', 'published'],
        held: ['published', 'registration_open', 'registration_closed'],
        cancelled: ['draft', 'published', 'registration_open', 'registration_closed'],
      };
      if (!allowed[status].includes(e.status)) throw new AppError('INVALID_STATE_TRANSITION', { from: e.status, to: status });
      const [u] = await tx.update(events).set({ status, updatedAt: new Date() }).where(eq(events.id, id)).returning();
      await this.audit.record({ action: `event.${status}`, targetType: 'event', targetId: id, reason });
      if (status === 'cancelled') await this.outbox.emit('event.cancelled', { eventId: id, reason: reason ?? null }, `event.cancelled:${id}`);
      return u!;
    });
  }

  async manageList() {
    return this.db.run(async (tx) => {
      const filter = await this.acl.filterFor('event.manage');
      const rows = await tx.select().from(events).orderBy(desc(events.startsAt)).limit(300);
      if (filter.all) return rows;
      // organisers see events of their units (and unit-less events only with tenant scope)
      const out = [];
      for (const e of rows) if (e.organizerUnitId && (await this.acl.has('event.manage', { unitId: e.organizerUnitId }))) out.push(e);
      return out;
    });
  }

  async manageGet(id: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, id);
      await this.assertManage(e.organizerUnitId);
      const counts = (
        await tx.execute<{ status: RegistrationStatus; n: number }>(sql`select status, count(*)::int as n from event_registrations where event_id = ${id} group by status`)
      ).rows;
      const [{ papers }] = (await tx.execute<{ papers: number }>(sql`select count(*)::int as papers from papers where event_id = ${id} and status <> 'draft'`)).rows as [{ papers: number }];
      return { ...e, page: normalizePage(e.page), pageFiles: await this.pageFileMeta(e.page), counts: Object.fromEntries(counts.map((c) => [c.status, c.n])), submittedPapers: papers };
    });
  }

  /** EVT-06: registrations in the organiser's scope, with answers. */
  async registrations(id: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, id);
      await this.assertManage(e.organizerUnitId);
      const rows = await tx
        .select({ r: eventRegistrations, fullName: users.fullName, mobile: users.mobile, email: users.email, homeTenant: tenants.nameFa })
        .from(eventRegistrations)
        .innerJoin(users, eq(users.id, eventRegistrations.userId))
        .leftJoin(tenants, eq(tenants.id, eventRegistrations.homeTenantId))
        .where(eq(eventRegistrations.eventId, id))
        .orderBy(asc(eventRegistrations.createdAt));
      const tickets = new Map((await tx.select({ id: eventTickets.id, title: eventTickets.title }).from(eventTickets).where(eq(eventTickets.eventId, id))).map((t) => [t.id, t.title] as const));
      const codes = new Map((await tx.select({ id: eventDiscounts.id, code: eventDiscounts.code }).from(eventDiscounts).where(eq(eventDiscounts.eventId, id))).map((d) => [d.id, d.code] as const));
      // what each person bought, and who they brought (EVT-11)
      const ids = rows.map(({ r }) => r.id);
      const items = ids.length ? await tx.select().from(registrationItems).where(inArray(registrationItems.registrationId, ids)) : [];
      const guests = ids.length ? await tx.select().from(eventCompanions).where(inArray(eventCompanions.registrationId, ids)) : [];
      const itemsOf = (rid: string) => items.filter((i) => i.registrationId === rid);
      const guestsOf = (rid: string) => guests.filter((g) => g.registrationId === rid);
      return rows.map(({ r, fullName, mobile, email, homeTenant }) => ({
        id: r.id,
        status: r.status,
        code: r.code,
        fullName,
        mobile,
        email,
        homeTenant,
        answers: r.answers,
        attendedAt: r.attendedAt,
        createdAt: r.createdAt,
        ticket: r.ticketId ? (tickets.get(r.ticketId) ?? null) : null,
        discountCode: r.discountId ? (codes.get(r.discountId) ?? null) : null,
        subtotal: r.subtotal,
        discount: r.discount,
        total: r.total,
        items: itemsOf(r.id).map((i) => ({ refType: i.refType, refId: i.refId, title: i.title, qty: i.qty, amount: i.amount, companionId: i.companionId })),
        companions: guestsOf(r.id).map((g) => ({ id: g.id, fullName: g.fullName, relation: g.relation, code: g.code, attendedAt: g.attendedAt })),
      }));
    });
  }

  /** CSV with a BOM so Excel opens Persian text correctly. */
  async exportCsv(id: string) {
    const e = await this.db.run((tx) => this.load(tx, id));
    const rows = await this.registrations(id);
    const form = (e.form as { key: string; label: string }[]) ?? [];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['کد', 'نام', 'موبایل', 'ایمیل', 'دانشگاه', 'گروه ثبت‌نام', 'کارگاه‌ها', 'غذا و اسکان', 'همراهان', 'مبلغ', 'تخفیف', 'پرداختنی', 'کد تخفیف', 'وضعیت', 'حضور', 'تاریخ ثبت‌نام', ...form.map((f) => f.label)];
    const lines = rows.map((r) =>
      [
        r.code,
        r.fullName,
        r.mobile,
        r.email,
        r.homeTenant,
        r.ticket,
        r.items.filter((i) => i.refType === 'workshop').map((i) => i.title).join(' / '),
        r.items.filter((i) => i.refType === 'addon').map((i) => (i.qty > 1 ? `${i.title} ×${i.qty}` : i.title)).join(' / '),
        r.companions.map((c) => c.fullName).join(' / '),
        r.subtotal,
        r.discount,
        r.total,
        r.discountCode,
        r.status,
        r.attendedAt ? 'بله' : '',
        r.createdAt.toISOString(),
        ...form.map((f) => r.answers[f.key]),
      ]
        .map(esc)
        .join(','),
    );
    await this.audit.record({ action: 'event.registrations.exported', targetType: 'event', targetId: id, after: { rows: rows.length } });
    return { filename: `registrations-${id.slice(0, 8)}.csv`, body: `﻿${[head.map(esc).join(','), ...lines].join('\r\n')}` };
  }

  async decide(registrationId: string, approve: boolean) {
    return this.db.run(async (tx) => {
      const [r] = await tx.select().from(eventRegistrations).where(eq(eventRegistrations.id, registrationId)).limit(1);
      if (!r) throw new AppError('NOT_FOUND');
      const e = await this.load(tx, r.eventId);
      await this.assertManage(e.organizerUnitId);
      if (r.status !== 'pending') throw new AppError('INVALID_STATE_TRANSITION');
      await tx.update(eventRegistrations).set({ status: approve ? 'approved' : 'rejected', decidedAt: new Date() }).where(eq(eventRegistrations.id, r.id));
      await this.outbox.emit('event.registration.decided', { eventId: e.id, registrationId: r.id, approved: approve }, `event.registration.decided:${r.id}`, e.tenantId, tx);
      if (!approve) await this.promote(tx, e);
      return { id: r.id, status: approve ? 'approved' : 'rejected' };
    });
  }

  async attendance(registrationId: string, attended: boolean) {
    return this.db.run(async (tx) => {
      const [r] = await tx.select().from(eventRegistrations).where(eq(eventRegistrations.id, registrationId)).limit(1);
      if (!r) throw new AppError('NOT_FOUND');
      const e = await this.load(tx, r.eventId);
      await this.assertManage(e.organizerUnitId);
      if (!ACTIVE.includes(r.status)) throw new AppError('INVALID_STATE_TRANSITION');
      await tx.update(eventRegistrations).set({ attendedAt: attended ? new Date() : null }).where(eq(eventRegistrations.id, r.id));
      return { id: r.id, attended };
    });
  }

  // ── EVT-12: the entry badge and the door ──────────────────────────────────

  /** Today in Tehran as YYYY-MM-DD: the day a gate scan belongs to. */
  private tehranDay(at = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(at);
  }

  /**
   * Everything printed on the badges of one registration: the participant and each companion,
   * with the group they took, the workshops they sit in and the meals or beds they hold.
   */
  private async badgeOf(tx: Executor, e: EventRow, r: typeof eventRegistrations.$inferSelect) {
    const [items, guests, owner, home, workshops, addons, days, scans] = await Promise.all([
      tx.select().from(registrationItems).where(eq(registrationItems.registrationId, r.id)),
      tx.select().from(eventCompanions).where(eq(eventCompanions.registrationId, r.id)).orderBy(asc(eventCompanions.createdAt)),
      this.db.sys.select({ fullName: users.fullName }).from(users).where(eq(users.id, r.userId)).limit(1),
      r.homeTenantId ? this.db.sys.select({ nameFa: tenants.nameFa }).from(tenants).where(eq(tenants.id, r.homeTenantId)).limit(1) : Promise.resolve([]),
      tx.select().from(eventWorkshops).where(eq(eventWorkshops.eventId, e.id)),
      tx.select().from(eventAddons).where(eq(eventAddons.eventId, e.id)),
      tx.select().from(eventDays).where(eq(eventDays.eventId, e.id)).orderBy(asc(eventDays.day)),
      tx.select().from(eventCheckins).where(eq(eventCheckins.registrationId, r.id)).orderBy(desc(eventCheckins.at)),
    ]);
    const wOf = new Map(workshops.map((w) => [w.id, w] as const));
    const aOf = new Map(addons.map((a) => [a.id, a] as const));
    const ticket = items.find((i) => i.refType === 'ticket');
    const used = (companionId: string | null, kind: 'workshop' | 'addon', refId: string) =>
      scans.filter((s) => s.companionId === companionId && s.kind === kind && s.refId === refId).length;

    const person = (companionId: string | null, fullName: string, subtitle: string | null, code: string, attendedAt: Date | null) => {
      const mine = items.filter((i) => i.companionId === companionId);
      return {
        kind: companionId ? ('companion' as const) : ('participant' as const),
        id: companionId ?? r.id,
        registrationId: r.id,
        companionId,
        fullName,
        subtitle,
        code,
        attendedAt,
        enteredToday: scans.some((s) => s.kind === 'entry' && s.companionId === companionId && s.onDay === this.tehranDay()),
        ticket: companionId ? null : (ticket?.title ?? null),
        workshops: mine
          .filter((i) => i.refType === 'workshop')
          .map((i) => {
            const w = wOf.get(i.refId);
            return { id: i.refId, title: i.title, dayId: w?.dayId ?? null, startsAt: w?.startsAt ?? null, endsAt: w?.endsAt ?? null, room: w?.room ?? null, qty: i.qty, used: used(companionId, 'workshop', i.refId) };
          }),
        addons: mine
          .filter((i) => i.refType === 'addon')
          .map((i) => {
            const a = aOf.get(i.refId);
            return { id: i.refId, title: i.title, kind: a?.kind ?? 'other', dayId: a?.dayId ?? null, qty: i.qty, used: used(companionId, 'addon', i.refId) };
          }),
      };
    };

    return {
      event: { id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, location: e.location, organizer: e.organizer, coverFileId: e.coverFileId },
      days: days.map((d) => ({ id: d.id, day: d.day, title: d.title })),
      registration: { id: r.id, status: r.status, code: r.code, total: r.total, createdAt: r.createdAt },
      people: [
        person(null, owner[0]?.fullName ?? '—', home[0]?.nameFa ?? null, r.code, r.attendedAt),
        ...guests.map((g) => person(g.id, g.fullName, g.relation ?? 'همراه', g.code, g.attendedAt)),
      ],
    };
  }

  /** The participant's own badge (and their companions'), ready to print or show at the gate. */
  async badge(eventId: string) {
    const ctx = requestContext.get();
    if (!ctx.userId) throw new AppError('UNAUTHENTICATED');
    // the event may belong to another university (a shared conference): read it in its own tenant
    const [r] = await this.db.sys
      .select()
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.userId, ctx.userId), sql`${eventRegistrations.status} <> 'cancelled'`))
      .limit(1);
    if (!r) throw new AppError('NOT_FOUND');
    if (!ACTIVE.includes(r.status)) throw new AppError('BADGE_NOT_ACTIVE');
    return this.db.withTenant(r.tenantId, async (tx) => this.badgeOf(tx, await this.load(tx, eventId), r));
  }

  /** The person behind a scanned code, with what they may be given and what they already took. */
  async scan(eventId: string, rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const found = await this.findByCode(tx, e.id, code);
      const badge = await this.badgeOf(tx, e, found.registration);
      const who = badge.people.find((p) => p.companionId === found.companionId)!;
      return { ...badge, person: who, active: ACTIVE.includes(found.registration.status) };
    });
  }

  /** Which registration (and which companion of it) a badge code belongs to. */
  private async findByCode(tx: Executor, eventId: string, code: string) {
    const [r] = await tx.select().from(eventRegistrations).where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.code, code))).limit(1);
    if (r) return { registration: r, companionId: null as string | null };
    const rows = await tx
      .select({ g: eventCompanions, r: eventRegistrations })
      .from(eventCompanions)
      .innerJoin(eventRegistrations, eq(eventRegistrations.id, eventCompanions.registrationId))
      .where(and(eq(eventCompanions.code, code), eq(eventRegistrations.eventId, eventId)))
      .limit(1);
    if (!rows.length) throw new AppError('BADGE_NOT_FOUND');
    return { registration: rows[0]!.r, companionId: rows[0]!.g.id };
  }

  /**
   * Record a scan: walking in through the gate, sitting down in a workshop, taking a meal. The
   * gate is once a day per badge; a workshop seat or a meal may be taken as many times as it was
   * bought, and no more.
   */
  async checkin(eventId: string, input: { code: string; kind: 'entry' | 'workshop' | 'addon'; refId?: string | null; note?: string | null }) {
    const ctx = requestContext.get();
    const code = input.code.trim().toUpperCase();
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const { registration: r, companionId } = await this.findByCode(tx, e.id, code);
      if (!ACTIVE.includes(r.status)) throw new AppError('BADGE_NOT_ACTIVE');

      let dayId: string | null = null;
      let title = 'ورود به همایش';
      if (input.kind === 'entry') {
        const today = this.tehranDay();
        const [already] = await tx
          .select({ id: eventCheckins.id })
          .from(eventCheckins)
          .where(
            and(
              eq(eventCheckins.registrationId, r.id),
              companionId ? eq(eventCheckins.companionId, companionId) : sql`${eventCheckins.companionId} is null`,
              eq(eventCheckins.kind, 'entry'),
              eq(eventCheckins.onDay, today),
            ),
          )
          .limit(1);
        if (already) throw new AppError('CHECKIN_ALREADY_DONE');
        const [day] = await tx.select({ id: eventDays.id }).from(eventDays).where(and(eq(eventDays.eventId, e.id), eq(eventDays.day, today))).limit(1);
        dayId = day?.id ?? null;
      } else {
        const refId = input.refId ?? null;
        if (!refId) throw new AppError('VALIDATION_FAILED');
        const [item] = await tx
          .select()
          .from(registrationItems)
          .where(
            and(
              eq(registrationItems.registrationId, r.id),
              eq(registrationItems.refType, input.kind),
              eq(registrationItems.refId, refId),
              companionId ? eq(registrationItems.companionId, companionId) : sql`${registrationItems.companionId} is null`,
            ),
          )
          .limit(1);
        if (!item) throw new AppError('CHECKIN_NOT_ENTITLED');
        const [{ n }] = (
          await tx.execute<{ n: number }>(sql`
            select count(*)::int as n from event_checkins
            where registration_id = ${r.id} and kind = ${input.kind} and ref_id = ${refId}
              and companion_id is not distinct from ${companionId}`)
        ).rows as [{ n: number }];
        if (n >= item.qty) throw new AppError('CHECKIN_ALREADY_DONE');
        title = item.title;
        if (input.kind === 'workshop') {
          const [w] = await tx.select({ dayId: eventWorkshops.dayId }).from(eventWorkshops).where(eq(eventWorkshops.id, refId)).limit(1);
          dayId = w?.dayId ?? null;
        } else {
          const [a] = await tx.select({ dayId: eventAddons.dayId }).from(eventAddons).where(eq(eventAddons.id, refId)).limit(1);
          dayId = a?.dayId ?? null;
        }
      }

      const [row] = await tx
        .insert(eventCheckins)
        .values({
          tenantId: e.tenantId,
          eventId: e.id,
          registrationId: r.id,
          companionId,
          kind: input.kind,
          refId: input.kind === 'entry' ? null : (input.refId ?? null),
          dayId,
          onDay: this.tehranDay(),
          note: input.note?.trim() || null,
          byUserId: ctx.userId ?? null,
        })
        .returning();
      // the gate also marks attendance, so the registrations table still answers "did they come?"
      if (input.kind === 'entry') {
        if (companionId) await tx.update(eventCompanions).set({ attendedAt: row!.at }).where(and(eq(eventCompanions.id, companionId), sql`${eventCompanions.attendedAt} is null`));
        else if (!r.attendedAt) await tx.update(eventRegistrations).set({ attendedAt: row!.at }).where(eq(eventRegistrations.id, r.id));
      }
      await this.audit.record({ action: 'event.checkin', targetType: 'event', targetId: e.id, after: { registrationId: r.id, companionId, kind: input.kind, refId: input.refId ?? null } });
      return { id: row!.id, at: row!.at, kind: input.kind, title, registrationId: r.id, companionId };
    });
  }

  /** The last scans of an event, newest first: the door's own log. */
  async checkinLog(eventId: string, limit = 50) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const rows = await tx
        .select({ c: eventCheckins, fullName: users.fullName, guest: eventCompanions.fullName, code: eventRegistrations.code, guestCode: eventCompanions.code })
        .from(eventCheckins)
        .innerJoin(eventRegistrations, eq(eventRegistrations.id, eventCheckins.registrationId))
        .innerJoin(users, eq(users.id, eventRegistrations.userId))
        .leftJoin(eventCompanions, eq(eventCompanions.id, eventCheckins.companionId))
        .where(eq(eventCheckins.eventId, e.id))
        .orderBy(desc(eventCheckins.at))
        .limit(Math.min(Math.max(limit, 1), 200));
      const [workshops, addons] = await Promise.all([
        tx.select({ id: eventWorkshops.id, title: eventWorkshops.title }).from(eventWorkshops).where(eq(eventWorkshops.eventId, e.id)),
        tx.select({ id: eventAddons.id, title: eventAddons.title }).from(eventAddons).where(eq(eventAddons.eventId, e.id)),
      ]);
      const titles = new Map([...workshops, ...addons].map((x) => [x.id, x.title] as const));
      return rows.map(({ c, fullName, guest, code, guestCode }) => ({
        id: c.id,
        at: c.at,
        kind: c.kind,
        title: c.kind === 'entry' ? 'ورود به همایش' : (titles.get(c.refId!) ?? '—'),
        fullName: guest ?? fullName,
        companion: !!c.companionId,
        code: guestCode ?? code,
      }));
    });
  }

  /** Undo a scan that was recorded by mistake. */
  async removeCheckin(checkinId: string) {
    return this.db.run(async (tx) => {
      const [c] = await tx.select().from(eventCheckins).where(eq(eventCheckins.id, checkinId)).limit(1);
      if (!c) throw new AppError('NOT_FOUND');
      const e = await this.load(tx, c.eventId);
      await this.assertManage(e.organizerUnitId);
      await tx.delete(eventCheckins).where(eq(eventCheckins.id, c.id));
      if (c.kind === 'entry') {
        if (c.companionId) await tx.update(eventCompanions).set({ attendedAt: null }).where(eq(eventCompanions.id, c.companionId));
        else await tx.update(eventRegistrations).set({ attendedAt: null }).where(eq(eventRegistrations.id, c.registrationId));
      }
      await this.audit.record({ action: 'event.checkin.removed', targetType: 'event', targetId: e.id, before: { checkinId: c.id, kind: c.kind, refId: c.refId } });
      return { id: c.id, status: 'deleted' as const };
    });
  }

  /** Badges of everyone registered, for the organiser to print before the doors open. */
  async badges(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const regs = await tx
        .select()
        .from(eventRegistrations)
        .where(and(eq(eventRegistrations.eventId, e.id), inArray(eventRegistrations.status, ACTIVE)))
        .orderBy(asc(eventRegistrations.createdAt));
      const all = await Promise.all(regs.map((r) => this.badgeOf(tx, e, r)));
      return {
        event: all[0]?.event ?? { id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, location: e.location, organizer: e.organizer, coverFileId: e.coverFileId },
        days: all[0]?.days ?? [],
        people: all.flatMap((b) => b.people),
      };
    });
  }

  /** Other active universities an event can be shared with (EVT-02). */
  async partnerTenants() {
    const me = requestContext.get().tenant!.id;
    const rows = await this.db.sys.select({ id: tenants.id, nameFa: tenants.nameFa }).from(tenants).where(eq(tenants.status, 'active')).orderBy(asc(tenants.nameFa));
    return rows.filter((t) => t.id !== me);
  }

  // ── participants ───────────────────────────────────────────────────────

  /** Events this viewer may see: own tenant's (not drafts) plus other universities' public / shared ones. */
  async list(q: { upcoming?: boolean; limit: number; offset: number }) {
    const ctx = requestContext.get();
    const tenantId = ctx.tenant!.id;
    const rows = (
      await this.db.sys.execute<EventRow & Record<string, unknown>>(sql`
        select e.id, e.tenant_id, e.title, e.category, e.organizer, e.starts_at, e.ends_at, e.location, e.online_url, e.cover_file_id,
               e.status, e.visibility, e.capacity, e.registration_deadline, e.fee_amount, (e.paper_track_id is not null and e.paper_call_status = 'approved' and (e.paper_deadline is null or e.paper_deadline > now())) as call_open, t.name_fa as tenant_name, t.slug as tenant_slug,
               (select count(*)::int from event_registrations r where r.event_id = e.id and r.status in ('registered', 'pending', 'approved', 'awaiting_payment')) as taken
        from events e join tenants t on t.id = e.tenant_id and t.status = 'active'
        where e.status <> 'draft'
          and (e.tenant_id = ${tenantId} or e.visibility = 'public' or (e.visibility = 'selected_tenants' and ${tenantId}::uuid = any(e.visible_tenant_ids)))
          ${q.upcoming ? sql`and e.ends_at >= now()` : sql``}
        order by e.starts_at ${q.upcoming ? sql`asc` : sql`desc`}
        limit ${q.limit} offset ${q.offset}`)
    ).rows;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      organizer: r.organizer,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      location: r.location,
      online: !!r.online_url,
      coverFileId: r.cover_file_id,
      status: r.status,
      capacity: r.capacity,
      taken: r.taken,
      registrationDeadline: r.registration_deadline,
      feeAmount: r.fee_amount === null ? null : Number(r.fee_amount),
      callForPapers: !!r.call_open,
      host: r.tenant_id === tenantId ? null : { nameFa: r.tenant_name, slug: r.tenant_slug },
    }));
  }

  /** One event if this viewer's university may see it (own, public or shared). */
  private async visibleEvent(eventId: string, viewerTenantId = requestContext.get().tenant!.id): Promise<EventRow> {
    const tenantId = viewerTenantId;
    const [e] = await this.db.sys.select().from(events).where(eq(events.id, eventId)).limit(1);
    const ok =
      e &&
      e.status !== 'draft' &&
      (e.tenantId === tenantId || e.visibility === 'public' || (e.visibility === 'selected_tenants' && e.visibleTenantIds.includes(tenantId)));
    if (!ok) throw new AppError('NOT_FOUND');
    return e!;
  }

  /** Type and size of the page's downloadable files, so visitors know what they are fetching. */
  private async pageFileMeta(page: EventRow['page']) {
    const ids = (page?.sections ?? []).flatMap((s) => (s.type === 'downloads' ? s.items.map((d) => d.fileId) : []));
    if (!ids.length) return {};
    const rows = await this.db.sys
      .select({ id: fileObjects.id, mimeType: fileObjects.mimeType, sizeBytes: fileObjects.sizeBytes })
      .from(fileObjects)
      .where(inArray(fileObjects.id, [...new Set(ids)]));
    return Object.fromEntries(rows.map((r) => [r.id, { mimeType: r.mimeType, sizeBytes: r.sizeBytes }]));
  }

  /** An image the visible event's page shows (banner, …) — never any other file. */
  async pageFile(viewerTenantSlug: string, eventId: string, fileId: string) {
    const [t] = await this.db.sys.select({ id: tenants.id, status: tenants.status }).from(tenants).where(eq(tenants.slug, viewerTenantSlug)).limit(1);
    if (!t || t.status !== 'active') throw new AppError('NOT_FOUND');
    const e = await this.visibleEvent(eventId, t.id);
    if (!pageFileIds(e.page).includes(fileId)) throw new AppError('NOT_FOUND');
    const [f] = await this.db.sys.select().from(fileObjects).where(eq(fileObjects.id, fileId)).limit(1);
    if (!f || f.tenantId !== e.tenantId || f.isConfidential || (f.scanStatus !== 'clean' && f.scanStatus !== 'skipped')) throw new AppError('NOT_FOUND');
    return f;
  }

  /** Cover image of a visible event (non-confidential, scanned). */
  async coverFile(viewerTenantSlug: string, eventId: string) {
    const [t] = await this.db.sys.select({ id: tenants.id, status: tenants.status }).from(tenants).where(eq(tenants.slug, viewerTenantSlug)).limit(1);
    if (!t || t.status !== 'active') throw new AppError('NOT_FOUND');
    const e = await this.visibleEvent(eventId, t.id);
    if (!e.coverFileId) throw new AppError('NOT_FOUND');
    const [f] = await this.db.sys.select().from(fileObjects).where(eq(fileObjects.id, e.coverFileId)).limit(1);
    if (!f || f.tenantId !== e.tenantId || f.isConfidential || (f.scanStatus !== 'clean' && f.scanStatus !== 'skipped')) throw new AppError('NOT_FOUND');
    return f;
  }

  /**
   * EVT-11 for the event page: the call's track, deadline and whether this viewer may submit.
   * Papers live in the organising university: its own members can submit, and when the call is open
   * to everyone, anyone signed in on that university's site (they become an outside author).
   */
  private async callInfo(e: EventRow, userId: string | null) {
    if (!e.paperTrackId) return null;
    const [track] = (await this.db.sys.execute<{ name_fa: string; review_mode: string; file_rules: PaperFileRules }>(sql`select name_fa, review_mode, file_rules from paper_tracks where id = ${e.paperTrackId}`)).rows;
    if (e.paperCallStatus !== 'approved') return null;
    const open = ['published', 'registration_open', 'registration_closed'].includes(e.status) && (!e.paperDeadline || e.paperDeadline > new Date());
    const sameTenant = requestContext.get().tenant!.id === e.tenantId;
    const openToAll = !!e.paperRule?.anyone;
    const check = userId && sameTenant && !openToAll ? await this.eligible({ ...e, registrationRule: e.paperRule ?? { members: true } }, userId) : null;
    const eligible = openToAll ? !!userId && sameTenant : !!check?.ok && !!check.membershipId;
    return { open, deadline: e.paperDeadline, trackName: track?.name_fa ?? '', reviewMode: track?.review_mode ?? null, fileRules: track?.file_rules ?? null, eligible, ownMembersOnly: !sameTenant && !openToAll, openToAll, flow: e.paperFlow };
  }

  /** EVT-03: may this signed-in user register? Evaluated against the organising tenant. */
  private async eligible(e: EventRow, userId: string): Promise<{ ok: boolean; membershipId: string | null }> {
    const ctx = requestContext.get();
    const rule = e.registrationRule;
    const [m] = await this.db.sys
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.tenantId, e.tenantId), eq(memberships.userId, userId), eq(memberships.status, 'active')))
      .limit(1);
    const membershipId = m?.id ?? null;
    if (rule.authenticated) return { ok: true, membershipId };
    if (rule.tenants?.length && ctx.membershipStatus === 'active' && rule.tenants.includes(ctx.tenant!.id)) return { ok: true, membershipId };
    if (!membershipId) return { ok: false, membershipId };
    if (rule.members) return { ok: true, membershipId };
    if (rule.roles?.length) {
      const r = await this.db.sys.execute(sql`
        select 1 from role_assignments ra join roles r on r.id = ra.role_id and r.archived_at is null
        where ra.membership_id = ${membershipId} and ra.revoked_at is null and ra.valid_from <= now() and (ra.valid_to is null or ra.valid_to > now())
          and r.key = any(${pgArray(rule.roles)}::text[]) limit 1`);
      if (r.rows.length) return { ok: true, membershipId };
    }
    if (rule.units?.length) {
      for (const u of rule.units) {
        const r = await this.db.sys.execute(sql`
          select 1 from membership_units mu join org_units mine on mine.id = mu.unit_id join org_units target on target.id = ${u.id}
          where mu.membership_id = ${membershipId} and (mine.id = target.id or (${!!u.tree} and mine.path like target.path || '%')) limit 1`);
        if (r.rows.length) return { ok: true, membershipId };
      }
    }
    return { ok: false, membershipId };
  }

  async detail(eventId: string) {
    const e = await this.visibleEvent(eventId);
    const ctx = requestContext.get();
    const [mine] = ctx.userId
      ? await this.db.sys
          .select()
          .from(eventRegistrations)
          .where(and(eq(eventRegistrations.eventId, e.id), eq(eventRegistrations.userId, ctx.userId), sql`${eventRegistrations.status} <> 'cancelled'`))
          .limit(1)
      : [];
    const [{ taken }] = (await this.db.sys.execute<{ taken: number }>(sql`select count(*)::int as taken from event_registrations where event_id = ${e.id} and status in ('registered', 'pending', 'approved', 'awaiting_payment')`)).rows as [{ taken: number }];
    const [host] = await this.db.sys.select({ nameFa: tenants.nameFa, slug: tenants.slug }).from(tenants).where(eq(tenants.id, e.tenantId));
    const eligible = ctx.userId ? (await this.eligible(e, ctx.userId)).ok : false;
    const open = e.status === 'registration_open' && (!e.registrationDeadline || e.registrationDeadline > new Date());
    return {
      id: e.id,
      title: e.title,
      descriptionHtml: e.descriptionHtml,
      category: e.category,
      organizer: e.organizer,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      location: e.location,
      onlineUrl: mine && ACTIVE.includes(mine.status) ? e.onlineUrl : e.onlineUrl ? 'registered-only' : null,
      coverFileId: e.coverFileId,
      page: normalizePage(e.page),
      pageFiles: await this.pageFileMeta(e.page),
      status: e.status,
      capacity: e.capacity,
      taken,
      waitlist: e.waitlist,
      registrationDeadline: e.registrationDeadline,
      requiresApproval: e.requiresApproval,
      allowCancel: e.allowCancel,
      form: e.form,
      host: e.tenantId === ctx.tenant!.id ? null : host,
      registration: { open, eligible, full: !!e.capacity && taken >= e.capacity },
      days: await this.db.sys.select().from(eventDays).where(eq(eventDays.eventId, e.id)).orderBy(asc(eventDays.day)),
      tickets: await this.publicTickets(e, ctx.userId ?? null),
      ...(await this.publicExtras(e.id)),
      companions: { enabled: e.companionsEnabled, fee: e.companionFee, max: e.companionMax },
      forum: { enabled: e.forumEnabled, writers: e.forumWriters },
      /** EVT-16: whether a call of the conference is open right now */
      hasCalls:
        (
          await this.db.sys.execute<{ n: number }>(
            sql`select count(*)::int as n from event_calls
                 where event_id = ${e.id} and active
                   and (opens_at is null or opens_at <= now())
                   and (closes_at is null or closes_at > now())`,
          )
        ).rows[0]!.n > 0,
      /** EVT-15: whether a programme has been published, so the page can offer the link */
      hasProgram: (await this.db.sys.select({ id: eventSessions.id }).from(eventSessions).where(and(eq(eventSessions.eventId, e.id), eq(eventSessions.active, true))).limit(1)).length > 0,
      callForPapers: await this.callInfo(e, ctx.userId ?? null),
      mine: mine ? { id: mine.id, status: mine.status, code: mine.code, attended: !!mine.attendedAt, paymentId: mine.paymentRequestId } : null,
      feeAmount: e.feeAmount,
    };
  }


  // ── EVT-10: days, registration groups, discount codes ─────────────────────

  /** The organiser's own view of a group: what it costs and how many seats went. */
  private async ticketRows(tx: Executor, eventId: string) {
    const rows = await tx.select().from(eventTickets).where(eq(eventTickets.eventId, eventId)).orderBy(asc(eventTickets.sort), asc(eventTickets.createdAt));
    const sold = new Map(
      (
        await tx.execute<{ ticket_id: string; n: number }>(
          sql`select ticket_id, count(*)::int as n from event_registrations
              where event_id = ${eventId} and ticket_id is not null and status in ('registered', 'pending', 'approved', 'awaiting_payment')
              group by ticket_id`,
        )
      ).rows.map((r) => [r.ticket_id, r.n] as const),
    );
    return rows.map((t) => ({ ...t, sold: sold.get(t.id) ?? 0 }));
  }

  async days(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      return tx.select().from(eventDays).where(eq(eventDays.eventId, eventId)).orderBy(asc(eventDays.day));
    });
  }

  /** The whole list at once: the day editor is a table the organiser fills in and saves. */
  async saveDays(eventId: string, input: unknown) {
    const parsed = daysSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: 'days' });
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      await tx.delete(eventDays).where(eq(eventDays.eventId, eventId));
      if (parsed.data.length)
        await tx.insert(eventDays).values(
          parsed.data.map((d, i) => ({
            tenantId: e.tenantId,
            eventId,
            day: d.day,
            title: d.title?.trim() || null,
            startsAt: d.startsAt ? new Date(d.startsAt) : null,
            endsAt: d.endsAt ? new Date(d.endsAt) : null,
            sort: i,
          })),
        );
      await this.audit.record({ action: 'event.days.saved', targetType: 'event', targetId: eventId, after: { days: parsed.data.length } });
      return tx.select().from(eventDays).where(eq(eventDays.eventId, eventId)).orderBy(asc(eventDays.day));
    });
  }

  async tickets(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      return this.ticketRows(tx, eventId);
    });
  }

  async saveTicket(eventId: string, input: unknown, ticketId?: string) {
    const parsed = ticketSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') || 'ticket' });
    const t: TicketInput = parsed.data;
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const values = {
        title: t.title,
        note: t.note?.trim() || null,
        amount: t.amount,
        capacity: t.capacity ?? null,
        salesFrom: t.salesFrom ? new Date(t.salesFrom) : null,
        salesTo: t.salesTo ? new Date(t.salesTo) : null,
        eligibility: t.eligibility as RegistrationRule,
        requiresDocs: t.requiresDocs,
        active: t.active,
        sort: t.sort,
      };
      const [row] = ticketId
        ? await tx
            .update(eventTickets)
            .set({ ...values, updatedAt: new Date() })
            .where(and(eq(eventTickets.id, ticketId), eq(eventTickets.eventId, eventId)))
            .returning()
        : await tx
            .insert(eventTickets)
            .values({ tenantId: e.tenantId, eventId, ...values })
            .returning();
      if (!row) throw new AppError('NOT_FOUND');
      // the group's own tariff, so the price list keeps its history like every other fee (PAY-10)
      await this.syncTicketFee(tx, e, row.id, row.title, row.amount);
      await this.audit.record({ action: ticketId ? 'event.ticket.updated' : 'event.ticket.created', targetType: 'event', targetId: eventId, after: { ticketId: row.id, title: row.title, amount: row.amount } });
      return row;
    });
  }

  /** A group that already has registrations is never deleted: its price history must stay. */
  async removeTicket(eventId: string, ticketId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const [{ n }] = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from event_registrations where ticket_id = ${ticketId}`)).rows as [{ n: number }];
      if (n) throw new AppError('TICKET_IN_USE');
      await tx.delete(eventTickets).where(and(eq(eventTickets.id, ticketId), eq(eventTickets.eventId, eventId)));
      await this.audit.record({ action: 'event.ticket.deleted', targetType: 'event', targetId: eventId, before: { ticketId } });
      return { ok: true };
    });
  }

  private async syncTicketFee(tx: Executor, e: EventRow, ticketId: string, title: string, amount: number) {
    // a free group has nothing to charge, and a tariff is always a positive amount
    if (amount <= 0) return;
    // the fee key must stay within 80 characters: the group's own id is unique on its own
    const key = `ticket:${ticketId}`;
    const current = await this.payments.currentFee(tx, key);
    if (current?.amount === amount) return;
    const [{ v }] = (await tx.execute<{ v: number }>(sql`select coalesce(max(version), 0)::int + 1 as v from fee_schedules where service_key = ${key}`)).rows as [{ v: number }];
    await tx.insert(feeSchedules).values({ tenantId: e.tenantId, serviceKey: key, title: `${title} — ${e.title}`.slice(0, 200), amount, version: v, createdBy: requestContext.get().userId });
  }

  async discounts(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      return tx.select().from(eventDiscounts).where(eq(eventDiscounts.eventId, eventId)).orderBy(desc(eventDiscounts.createdAt));
    });
  }

  async saveDiscount(eventId: string, input: unknown, discountId?: string) {
    const parsed = discountSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') || 'discount' });
    const d: DiscountInput = parsed.data;
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const values = {
        code: normalizeCode(d.code),
        kind: d.kind,
        value: d.value,
        maxUses: d.maxUses ?? null,
        perUserLimit: d.perUserLimit,
        validFrom: d.validFrom ? new Date(d.validFrom) : null,
        validTo: d.validTo ? new Date(d.validTo) : null,
        ticketIds: d.ticketIds,
        active: d.active,
      };
      const [row] = discountId
        ? await tx
            .update(eventDiscounts)
            .set(values)
            .where(and(eq(eventDiscounts.id, discountId), eq(eventDiscounts.eventId, eventId)))
            .returning()
        : await tx
            .insert(eventDiscounts)
            .values({ tenantId: e.tenantId, eventId, createdBy: requestContext.get().userId, ...values })
            .returning();
      if (!row) throw new AppError('NOT_FOUND');
      await this.audit.record({ action: discountId ? 'event.discount.updated' : 'event.discount.created', targetType: 'event', targetId: eventId, after: { discountId: row.id, code: row.code, kind: row.kind, value: row.value } });
      return row;
    });
  }

  async removeDiscount(eventId: string, discountId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      await tx.update(eventDiscounts).set({ active: false }).where(and(eq(eventDiscounts.id, discountId), eq(eventDiscounts.eventId, eventId)));
      await this.audit.record({ action: 'event.discount.disabled', targetType: 'event', targetId: eventId, before: { discountId } });
      return { ok: true };
    });
  }

  /** The groups a visitor sees on the event page: price, seats left, and whether they qualify. */
  private async publicTickets(e: EventRow, userId: string | null) {
    const rows = await this.ticketRows(this.db.sys, e.id);
    const now = new Date();
    return Promise.all(
      rows
        .filter((t) => t.active)
        .map(async (t) => {
          const left = t.capacity === null ? null : Math.max(0, t.capacity - t.sold);
          const hasRule = Object.values(t.eligibility ?? {}).some((v) => (Array.isArray(v) ? v.length : !!v));
          const eligible = !userId ? false : hasRule ? (await this.eligible({ ...e, registrationRule: t.eligibility }, userId)).ok : (await this.eligible(e, userId)).ok;
          return {
            id: t.id,
            title: t.title,
            note: t.note,
            amount: t.amount,
            capacity: t.capacity,
            remaining: left,
            requiresDocs: t.requiresDocs,
            salesFrom: t.salesFrom,
            salesTo: t.salesTo,
            open: onSale(t, now) && left !== 0,
            eligible,
          };
        }),
    );
  }


  // ── EVT-11: workshops, the day's extras, companions ───────────────────────

  async workshops(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      return (await this.extras(tx, eventId)).workshops;
    });
  }

  async saveWorkshop(eventId: string, input: unknown, workshopId?: string) {
    const parsed = workshopSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') || 'workshop' });
    const w = parsed.data;
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const values = {
        dayId: w.dayId ?? null,
        title: w.title,
        description: w.description?.trim() || null,
        presenter: w.presenter?.trim() || null,
        startsAt: w.startsAt ? new Date(w.startsAt) : null,
        endsAt: w.endsAt ? new Date(w.endsAt) : null,
        room: w.room?.trim() || null,
        capacity: w.capacity ?? null,
        amount: w.amount,
        certificate: w.certificate,
        forCompanions: w.forCompanions,
        active: w.active,
        sort: w.sort,
      };
      const [row] = workshopId
        ? await tx
            .update(eventWorkshops)
            .set({ ...values, updatedAt: new Date() })
            .where(and(eq(eventWorkshops.id, workshopId), eq(eventWorkshops.eventId, eventId)))
            .returning()
        : await tx
            .insert(eventWorkshops)
            .values({ tenantId: e.tenantId, eventId, ...values })
            .returning();
      if (!row) throw new AppError('NOT_FOUND');
      await this.audit.record({ action: workshopId ? 'event.workshop.updated' : 'event.workshop.created', targetType: 'event', targetId: eventId, after: { workshopId: row.id, title: row.title, amount: row.amount } });
      return row;
    });
  }

  async removeWorkshop(eventId: string, workshopId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const [{ n }] = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from registration_items where ref_id = ${workshopId}`)).rows as [{ n: number }];
      if (n) throw new AppError('WORKSHOP_IN_USE');
      await tx.delete(eventWorkshops).where(and(eq(eventWorkshops.id, workshopId), eq(eventWorkshops.eventId, eventId)));
      await this.audit.record({ action: 'event.workshop.deleted', targetType: 'event', targetId: eventId, before: { workshopId } });
      return { ok: true };
    });
  }

  async addons(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      return (await this.extras(tx, eventId)).addons;
    });
  }

  async saveAddon(eventId: string, input: unknown, addonId?: string) {
    const parsed = addonSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') || 'addon' });
    const a = parsed.data;
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const values = {
        dayId: a.dayId ?? null,
        kind: a.kind,
        title: a.title,
        note: a.note?.trim() || null,
        amount: a.amount,
        capacity: a.capacity ?? null,
        maxQty: a.maxQty,
        forCompanions: a.forCompanions,
        active: a.active,
        sort: a.sort,
      };
      const [row] = addonId
        ? await tx
            .update(eventAddons)
            .set({ ...values, updatedAt: new Date() })
            .where(and(eq(eventAddons.id, addonId), eq(eventAddons.eventId, eventId)))
            .returning()
        : await tx
            .insert(eventAddons)
            .values({ tenantId: e.tenantId, eventId, ...values })
            .returning();
      if (!row) throw new AppError('NOT_FOUND');
      await this.audit.record({ action: addonId ? 'event.addon.updated' : 'event.addon.created', targetType: 'event', targetId: eventId, after: { addonId: row.id, kind: row.kind, title: row.title, amount: row.amount } });
      return row;
    });
  }

  async removeAddon(eventId: string, addonId: string) {
    return this.db.run(async (tx) => {
      const e = await this.load(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const [{ n }] = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from registration_items where ref_id = ${addonId}`)).rows as [{ n: number }];
      if (n) throw new AppError('ADDON_IN_USE');
      await tx.delete(eventAddons).where(and(eq(eventAddons.id, addonId), eq(eventAddons.eventId, eventId)));
      await this.audit.record({ action: 'event.addon.deleted', targetType: 'event', targetId: eventId, before: { addonId } });
      return { ok: true };
    });
  }

  /** The extras a visitor may add, with the seats left on each. */
  private async publicExtras(eventId: string) {
    const { workshops, addons } = await this.extras(this.db.sys, eventId);
    return {
      workshops: workshops
        .filter((w) => w.active)
        .map((w) => ({
          id: w.id,
          dayId: w.dayId,
          title: w.title,
          description: w.description,
          presenter: w.presenter,
          startsAt: w.startsAt,
          endsAt: w.endsAt,
          room: w.room,
          amount: w.amount,
          capacity: w.capacity,
          remaining: w.remaining,
          certificate: w.certificate,
          forCompanions: w.forCompanions,
        })),
      addons: addons
        .filter((a) => a.active)
        .map((a) => ({ id: a.id, dayId: a.dayId, kind: a.kind, title: a.title, note: a.note, amount: a.amount, capacity: a.capacity, remaining: a.remaining, maxQty: a.maxQty, forCompanions: a.forCompanions })),
    };
  }

  /** How many of each workshop / extra are already taken, counting only seats that still hold. */
  private async takenByRef(tx: Executor, eventId: string) {
    const rows = (
      await tx.execute<{ ref_id: string; n: number }>(sql`
        select i.ref_id, sum(i.qty)::int as n from registration_items i
        join event_registrations r on r.id = i.registration_id
        where r.event_id = ${eventId} and r.status in ('registered', 'pending', 'approved', 'awaiting_payment') and i.ref_type <> 'ticket'
        group by i.ref_id`)
    ).rows;
    return new Map(rows.map((r) => [r.ref_id, r.n] as const));
  }

  /** The workshops and the day's extras as a visitor sees them: price, seats left, which day. */
  private async extras(tx: Executor, eventId: string) {
    const [workshops, addons, taken] = await Promise.all([
      tx.select().from(eventWorkshops).where(eq(eventWorkshops.eventId, eventId)).orderBy(asc(eventWorkshops.sort), asc(eventWorkshops.startsAt)),
      tx.select().from(eventAddons).where(eq(eventAddons.eventId, eventId)).orderBy(asc(eventAddons.sort), asc(eventAddons.createdAt)),
      this.takenByRef(tx, eventId),
    ]);
    const left = (r: { id: string; capacity: number | null }) => (r.capacity === null ? null : Math.max(0, r.capacity - (taken.get(r.id) ?? 0)));
    return {
      taken,
      workshops: workshops.map((w) => ({ ...w, taken: taken.get(w.id) ?? 0, remaining: left(w) })),
      addons: addons.map((a) => ({ ...a, taken: taken.get(a.id) ?? 0, remaining: left(a) })),
    };
  }

  /** One line of a basket; `who` is the index of the companion it belongs to, or null for the payer. */
  private line(refType: RegistrationItemRef, refId: string, title: string, unitAmount: number, qty: number, who: number | null) {
    return { refType, refId, title, qty, unitAmount, amount: unitAmount * qty, who };
  }

  /**
   * What this person would pay: the group's price, the workshops and the day's extras they chose,
   * a fee for every companion they bring, then the discount code. Used both by the portal, to show
   * the total before registering, and by register() itself, so the two never disagree.
   */
  private async priceBasket(tx: Executor, e: EventRow, userId: string, membershipId: string | null, input: BasketInput) {
    const rows = await this.ticketRows(tx, e.id);
    const lines: ReturnType<typeof this.line>[] = [];

    if (!rows.length) {
      // an event made before groups existed keeps its single fee
      if (e.feeAmount) lines.push(this.line('ticket', e.id, `ثبت‌نام «${e.title}»`, e.feeAmount, 1, null));
    } else {
      const t = rows.find((r) => r.id === input.ticketId);
      if (!t) throw new AppError('TICKET_REQUIRED');
      if (!onSale(t)) throw new AppError('TICKET_UNAVAILABLE');
      if (t.capacity !== null && t.sold >= t.capacity) throw new AppError('TICKET_FULL');
      const hasRule = Object.values(t.eligibility ?? {}).some((v) => (Array.isArray(v) ? v.length : !!v));
      if (hasRule && !(await this.eligible({ ...e, registrationRule: t.eligibility }, userId)).ok) throw new AppError('TICKET_NOT_ELIGIBLE');
      lines.push(this.line('ticket', t.id, t.title, t.amount, 1, null));
    }

    const { workshops, addons } = await this.extras(tx, e.id);
    // seats are counted across the whole basket: two companions on one workshop take two places
    const wanted = new Map<string, number>();
    const takeWorkshop = (id: string, who: number | null) => {
      const w = workshops.find((x) => x.id === id);
      if (!w || !w.active) throw new AppError('WORKSHOP_UNAVAILABLE');
      if (who !== null && !w.forCompanions) throw new AppError('WORKSHOP_NOT_FOR_COMPANIONS');
      const n = (wanted.get(id) ?? 0) + 1;
      wanted.set(id, n);
      if (w.remaining !== null && n > w.remaining) throw new AppError('WORKSHOP_FULL', { title: w.title });
      lines.push(this.line('workshop', w.id, w.title, w.amount, 1, who));
    };
    const takeAddon = ({ id, qty }: { id: string; qty: number }, who: number | null) => {
      const a = addons.find((x) => x.id === id);
      if (!a || !a.active) throw new AppError('ADDON_UNAVAILABLE');
      if (who !== null && !a.forCompanions) throw new AppError('ADDON_NOT_FOR_COMPANIONS');
      if (qty > a.maxQty) throw new AppError('VALIDATION_FAILED', { field: 'addons' });
      const n = (wanted.get(id) ?? 0) + qty;
      wanted.set(id, n);
      if (a.remaining !== null && n > a.remaining) throw new AppError('ADDON_FULL', { title: a.title });
      lines.push(this.line('addon', a.id, a.title, a.amount, qty, who));
    };

    for (const id of new Set(input.workshopIds)) takeWorkshop(id, null);
    for (const a of input.addons) takeAddon(a, null);

    if (input.companions.length) {
      if (!e.companionsEnabled) throw new AppError('COMPANIONS_NOT_ALLOWED');
      if (input.companions.length > e.companionMax) throw new AppError('COMPANIONS_TOO_MANY', { max: e.companionMax });
      input.companions.forEach((c, i) => {
        if (e.companionFee) lines.push(this.line('ticket', e.id, `همراه: ${c.fullName}`, e.companionFee, 1, i));
        for (const id of new Set(c.workshopIds)) takeWorkshop(id, i);
        for (const a of c.addons) takeAddon(a, i);
      });
    }

    const subtotal = lines.reduce((n, l) => n + l.amount, 0);
    let discount = 0;
    let discountRow: typeof eventDiscounts.$inferSelect | null = null;
    const code = input.discountCode?.trim();
    if (code) {
      const wantedCode = normalizeCode(code);
      const [d] = await tx
        .select()
        .from(eventDiscounts)
        .where(and(eq(eventDiscounts.eventId, e.id), eq(eventDiscounts.code, wantedCode)))
        .limit(1);
      const now = new Date();
      const ticketLine = lines.find((l) => l.refType === 'ticket' && l.who === null);
      const live =
        d && d.active && (!d.validFrom || d.validFrom <= now) && (!d.validTo || d.validTo > now) && (!d.ticketIds.length || (!!ticketLine && d.ticketIds.includes(ticketLine.refId)));
      if (!live) throw new AppError('DISCOUNT_INVALID');
      if (d!.maxUses !== null && d!.usedCount >= d!.maxUses) throw new AppError('DISCOUNT_EXHAUSTED');
      const [{ n }] = (
        await tx.execute<{ n: number }>(
          sql`select count(*)::int as n from event_registrations where discount_id = ${d!.id} and user_id = ${userId} and status <> 'cancelled'`,
        )
      ).rows as [{ n: number }];
      if (n >= d!.perUserLimit) throw new AppError('DISCOUNT_EXHAUSTED');
      discount = discountOff(d!, subtotal);
      discountRow = d!;
    }
    const ticketId = rows.length ? (input.ticketId ?? null) : null;
    return { ticketId, lines, subtotal, discount, total: Math.max(0, subtotal - discount), discountRow, membershipId };
  }

  /** Price preview for the portal: the same arithmetic, without writing anything. */
  async quote(eventId: string, input: unknown) {
    const parsed = basketSchema.safeParse(input ?? {});
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') || 'basket' });
    const me = this.me();
    const e = await this.visibleEvent(eventId);
    const { ok, membershipId } = await this.eligible(e, me.userId);
    if (!ok) throw new AppError('EVENT_NOT_ELIGIBLE');
    const q = await this.priceBasket(this.db.sys, e, me.userId, membershipId, parsed.data);
    return {
      subtotal: q.subtotal,
      discount: q.discount,
      total: q.total,
      code: q.discountRow?.code ?? null,
      lines: q.lines.map((l) => ({ title: l.title, qty: l.qty, amount: l.amount, who: l.who })),
    };
  }

  /** EVT-05/07: register once (idempotent); capacity, waitlist and approval decide the status. */
  async register(eventId: string, answers: unknown, basket: unknown = {}) {
    const parsed = basketSchema.safeParse(basket ?? {});
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') || 'basket' });
    const input = parsed.data;
    const me = this.me();
    const e = await this.visibleEvent(eventId);
    if (e.status !== 'registration_open' || (e.registrationDeadline && e.registrationDeadline < new Date())) throw new AppError('EVENT_REGISTRATION_CLOSED');
    const { ok, membershipId } = await this.eligible(e, me.userId);
    if (!ok) throw new AppError('EVENT_NOT_ELIGIBLE');
    const form = formSchema.parse(e.form);
    const values = form.length ? validateForm(form, answers ?? {}) : { public: {}, internal: {} };
    return this.db.withTenant(e.tenantId, async (tx) => {
      // serialise registrations of one event so capacity holds under concurrency
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${e.id}))`);
      const [existing] = await tx
        .select()
        .from(eventRegistrations)
        .where(and(eq(eventRegistrations.eventId, e.id), eq(eventRegistrations.userId, me.userId), sql`${eventRegistrations.status} <> 'cancelled'`))
        .limit(1);
      if (existing) return { id: existing.id, status: existing.status, code: existing.code, duplicate: true, paymentId: existing.paymentRequestId };
      const [{ taken }] = (await tx.execute<{ taken: number }>(sql`select count(*)::int as taken from event_registrations where event_id = ${e.id} and status in ('registered', 'pending', 'approved', 'awaiting_payment')`)).rows as [{ taken: number }];
      const full = !!e.capacity && taken >= e.capacity;
      if (full && !e.waitlist) throw new AppError('EVENT_FULL');
      // the price is settled inside the same lock, so a last seat cannot be sold twice
      const priced = await this.priceBasket(tx, e, me.userId, membershipId, input);
      const status: RegistrationStatus = full ? 'waitlisted' : priced.total > 0 ? 'awaiting_payment' : e.requiresApproval ? 'pending' : 'registered';
      const [r] = await tx
        .insert(eventRegistrations)
        .values({
          tenantId: e.tenantId,
          eventId: e.id,
          userId: me.userId,
          homeTenantId: me.tenantId,
          membershipId,
          status,
          answers: { ...values.public, ...values.internal },
          code: code(),
          ticketId: priced.ticketId,
          discountId: priced.discountRow?.id ?? null,
          subtotal: priced.subtotal,
          discount: priced.discount,
          total: priced.total,
        })
        .returning();
      // the companions first: their lines point at them
      const companionIds = input.companions.length
        ? (
            await tx
              .insert(eventCompanions)
              .values(
                input.companions.map((c) => ({
                  tenantId: e.tenantId,
                  registrationId: r!.id,
                  fullName: c.fullName,
                  nationalId: c.nationalId ?? null,
                  relation: c.relation ?? null,
                  mobile: c.mobile ?? null,
                  code: code(),
                })),
              )
              .returning({ id: eventCompanions.id })
          ).map((x) => x.id)
        : [];
      if (priced.lines.length)
        await tx.insert(registrationItems).values(
          priced.lines.map((l) => ({
            tenantId: e.tenantId,
            registrationId: r!.id,
            companionId: l.who === null ? null : (companionIds[l.who] ?? null),
            refType: l.refType,
            refId: l.refId,
            title: l.title,
            qty: l.qty,
            unitAmount: l.unitAmount,
            amount: l.amount,
          })),
        );
      if (priced.discountRow) await tx.update(eventDiscounts).set({ usedCount: sql`${eventDiscounts.usedCount} + 1` }).where(eq(eventDiscounts.id, priced.discountRow.id));
      const paymentId = status === 'awaiting_payment' ? await this.requestPayment(tx, e, r!.id, me.userId, membershipId, { ticketId: priced.ticketId, total: priced.total }) : null;
      if (status !== 'awaiting_payment') await this.outbox.emit('event.registered', { eventId: e.id, registrationId: r!.id, status }, `event.registered:${r!.id}`, e.tenantId, tx);
      return { id: r!.id, status: r!.status, code: r!.code, duplicate: false, paymentId };
    });
  }

  /** The participant cancels (if allowed); the first wait-listed person moves up. */
  async cancel(registrationId: string) {
    const me = this.me();
    const [r] = await this.db.sys.select().from(eventRegistrations).where(eq(eventRegistrations.id, registrationId)).limit(1);
    if (!r || r.userId !== me.userId) throw new AppError('NOT_FOUND');
    return this.db.withTenant(r.tenantId, async (tx) => {
      const e = await this.load(tx, r.eventId);
      if (!e.allowCancel || r.status === 'cancelled' || e.status === 'held') throw new AppError('INVALID_STATE_TRANSITION');
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${e.id}))`);
      if (r.status === 'awaiting_payment' && r.paymentRequestId) await this.payments.closeRequest(tx, r.paymentRequestId, 'registration_cancelled');
      await tx.update(eventRegistrations).set({ status: 'cancelled', cancelledAt: new Date() }).where(eq(eventRegistrations.id, r.id));
      if (HOLDING.includes(r.status)) await this.promote(tx, e);
      return { id: r.id, status: 'cancelled' };
    });
  }

  private async promote(tx: Executor, e: EventRow) {
    if (!e.capacity) return;
    const [{ taken }] = (await tx.execute<{ taken: number }>(sql`select count(*)::int as taken from event_registrations where event_id = ${e.id} and status in ('registered', 'pending', 'approved', 'awaiting_payment')`)).rows as [{ taken: number }];
    if (taken >= e.capacity) return;
    const [next] = await tx
      .select()
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.eventId, e.id), eq(eventRegistrations.status, 'waitlisted')))
      .orderBy(asc(eventRegistrations.createdAt))
      .limit(1);
    if (!next) return;
    await tx.update(eventRegistrations).set({ status: e.feeAmount ? 'awaiting_payment' : e.requiresApproval ? 'pending' : 'registered' }).where(eq(eventRegistrations.id, next.id));
    if (e.feeAmount) await this.requestPayment(tx, e, next.id, next.userId, next.membershipId);
    await this.outbox.emit('event.promoted', { eventId: e.id, registrationId: next.id }, `event.promoted:${next.id}`, e.tenantId, tx);
  }

  /** The signed-in user's registrations across universities. */
  async mine() {
    const me = this.me();
    const rows = await this.db.sys
      .select({ r: eventRegistrations, title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, location: events.location, eventStatus: events.status, host: tenants.nameFa })
      .from(eventRegistrations)
      .innerJoin(events, eq(events.id, eventRegistrations.eventId))
      .innerJoin(tenants, eq(tenants.id, events.tenantId))
      .where(and(eq(eventRegistrations.userId, me.userId), inArray(eventRegistrations.status, ['registered', 'pending', 'approved', 'waitlisted', 'rejected', 'awaiting_payment'])))
      .orderBy(desc(events.startsAt));
    return rows.map(({ r, ...x }) => ({ id: r.id, eventId: r.eventId, status: r.status, code: r.code, attended: !!r.attendedAt, paymentId: r.paymentRequestId, ...x }));
  }
}
