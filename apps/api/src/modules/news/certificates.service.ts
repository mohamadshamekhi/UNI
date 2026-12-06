import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { requestContext } from '../../common/context/request-context.js';
import { AppError } from '../../common/errors/app-error.js';
import { DbService, type Executor } from '../../database/db.service.js';
import {
  certificateTemplates,
  certificates,
  eventCheckins,
  eventCompanions,
  eventRegistrations,
  eventWorkshops,
  events,
  fileObjects,
  memberships,
  paperReviews,
  papers,
  registrationItems,
  tenants,
  users,
  type CertificateKind,
} from '../../database/schema.js';
import { AclService } from '../acl/acl.service.js';
import { AuditService } from '../audit/audit.service.js';

/**
 * EVT-13 — certificates. The organiser designs one per kind (artwork plus the places the name,
 * the title and the code are printed), then issues them in bulk; the holder prints their own,
 * and anyone can check the tracking code on a public page.
 */

const KINDS = ['participation', 'workshop', 'paper', 'review'] as const;

/** Everything a template may print; the editor offers exactly these. */
export const FIELD_KEYS = ['fullName', 'title', 'code', 'eventTitle', 'date', 'organizer', 'note', 'role'] as const;

const fieldSchema = z
  .object({
    key: z.enum(FIELD_KEYS),
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    size: z.number().min(6).max(120).default(18),
    weight: z.enum(['normal', 'bold']).default('normal'),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .default('#111827'),
    align: z.enum(['start', 'center', 'end']).default('center'),
    maxWidth: z.number().min(5).max(100).nullish(),
  })
  .strict();

export const templateSchema = z
  .object({
    kind: z.enum(KINDS),
    title: z.string().trim().min(2).max(200),
    backgroundFileId: z.string().uuid().nullish(),
    orientation: z.enum(['landscape', 'portrait']).default('landscape'),
    fields: z.array(fieldSchema).max(20).default([]),
    body: z.string().trim().max(2000).nullish(),
    active: z.boolean().default(true),
  })
  .strict();

export const issueSchema = z
  .object({
    kind: z.enum(KINDS),
    /** workshop / paper certificates are issued one thing at a time */
    refId: z.string().uuid().nullish(),
    /** only those who actually came through the door */
    attendedOnly: z.boolean().default(false),
    /** companions get one too (participation only) */
    companions: z.boolean().default(false),
    /** a subset; empty = everyone who qualifies */
    registrationIds: z.array(z.string().uuid()).max(2000).default([]),
    note: z.string().trim().max(300).nullish(),
  })
  .strict();

export type TemplateInput = z.infer<typeof templateSchema>;
export type IssueInput = z.infer<typeof issueSchema>;

const LABEL: Record<CertificateKind, string> = {
  participation: 'گواهی شرکت',
  workshop: 'گواهی کارگاه',
  paper: 'گواهی ارائه مقاله',
  review: 'گواهی داوری',
};

/** A tracking code people read out loud and type: no look-alike letters. */
const ALPHABET = 'ACDEFGHJKLMNPQRTUVWXY34679';
const trackingCode = () => {
  const raw = randomBytes(10);
  const body = [...raw].map((b) => ALPHABET[b % ALPHABET.length]).join('').slice(0, 9);
  return `${body.slice(0, 3)}-${body.slice(3, 6)}-${body.slice(6, 9)}`;
};

@Injectable()
export class CertificatesService {
  constructor(
    private readonly db: DbService,
    private readonly acl: AclService,
    private readonly audit: AuditService,
  ) {}

  private async assertManage(unitId: string | null) {
    if (!(await this.acl.has('event.manage', { unitId }))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
  }

  private async loadEvent(tx: Executor, eventId: string) {
    const [e] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
    if (!e) throw new AppError('NOT_FOUND');
    return e;
  }

  // ── templates ─────────────────────────────────────────────────────────────

  /** The event's own templates, with the university's ones filling the gaps. */
  async templates(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const rows = await tx
        .select()
        .from(certificateTemplates)
        .where(or(eq(certificateTemplates.eventId, eventId), isNull(certificateTemplates.eventId)))
        .orderBy(asc(certificateTemplates.kind));
      return rows.map((t) => ({ ...t, shared: t.eventId === null }));
    });
  }

  async saveTemplate(eventId: string, input: unknown, templateId?: string) {
    const parsed = templateSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    const v = parsed.data;
    const ctx = requestContext.get();
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      if (v.backgroundFileId) {
        const [f] = await tx.select({ id: fileObjects.id }).from(fileObjects).where(eq(fileObjects.id, v.backgroundFileId)).limit(1);
        if (!f) throw new AppError('NOT_FOUND', { field: 'backgroundFileId' });
      }
      const values = {
        tenantId: e.tenantId,
        eventId: e.id,
        kind: v.kind,
        title: v.title,
        backgroundFileId: v.backgroundFileId ?? null,
        orientation: v.orientation,
        fields: v.fields,
        body: v.body ?? null,
        active: v.active,
      };
      let row;
      if (templateId) {
        [row] = await tx
          .update(certificateTemplates)
          .set({ ...values, updatedAt: new Date() })
          .where(and(eq(certificateTemplates.id, templateId), eq(certificateTemplates.eventId, e.id)))
          .returning();
        if (!row) throw new AppError('NOT_FOUND');
      } else {
        const [existing] = await tx
          .select({ id: certificateTemplates.id })
          .from(certificateTemplates)
          .where(and(eq(certificateTemplates.eventId, e.id), eq(certificateTemplates.kind, v.kind)))
          .limit(1);
        if (existing) {
          [row] = await tx
            .update(certificateTemplates)
            .set({ ...values, updatedAt: new Date() })
            .where(eq(certificateTemplates.id, existing.id))
            .returning();
        } else {
          [row] = await tx.insert(certificateTemplates).values({ ...values, createdBy: ctx.userId ?? null }).returning();
        }
      }
      await this.audit.record({ action: templateId ? 'certificate.template.updated' : 'certificate.template.created', targetType: 'event', targetId: e.id, after: { templateId: row!.id, kind: row!.kind } });
      return row!;
    });
  }

  async removeTemplate(eventId: string, templateId: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const [t] = await tx.select().from(certificateTemplates).where(and(eq(certificateTemplates.id, templateId), eq(certificateTemplates.eventId, e.id))).limit(1);
      if (!t) throw new AppError('NOT_FOUND');
      const [used] = await tx.select({ id: certificates.id }).from(certificates).where(eq(certificates.templateId, t.id)).limit(1);
      if (used) throw new AppError('CERTIFICATE_TEMPLATE_IN_USE');
      await tx.delete(certificateTemplates).where(eq(certificateTemplates.id, t.id));
      await this.audit.record({ action: 'certificate.template.removed', targetType: 'event', targetId: e.id, before: { templateId: t.id, kind: t.kind } });
      return { id: t.id, status: 'deleted' as const };
    });
  }

  /** The artwork of a template, for the editor and for anybody printing a certificate of it. */
  async background(tenantSlug: string, templateId: string) {
    const [t] = await this.db.sys.select({ id: tenants.id, status: tenants.status }).from(tenants).where(eq(tenants.slug, tenantSlug)).limit(1);
    if (!t || t.status !== 'active') throw new AppError('NOT_FOUND');
    const [tpl] = await this.db.sys.select().from(certificateTemplates).where(eq(certificateTemplates.id, templateId)).limit(1);
    if (!tpl || tpl.tenantId !== t.id || !tpl.backgroundFileId) throw new AppError('NOT_FOUND');
    const [f] = await this.db.sys.select().from(fileObjects).where(eq(fileObjects.id, tpl.backgroundFileId)).limit(1);
    if (!f || f.tenantId !== tpl.tenantId || f.isConfidential || (f.scanStatus !== 'clean' && f.scanStatus !== 'skipped')) throw new AppError('NOT_FOUND');
    return f;
  }

  // ── issuing ───────────────────────────────────────────────────────────────

  /** Who qualifies for a certificate of this kind, and what their certificate would say. */
  private async candidates(tx: Executor, eventId: string, v: IssueInput) {
    type Row = { registrationId: string | null; companionId: string | null; userId: string | null; refId: string | null; fullName: string; title: string; role?: string };
    const e = await this.loadEvent(tx, eventId);

    if (v.kind === 'paper' || v.kind === 'review') {
      const rows: Row[] = [];
      const mine = await tx.select().from(papers).where(and(eq(papers.eventId, eventId), inArray(papers.status, ['accepted', 'accepted_conditional'])));
      const list = v.refId ? mine.filter((p) => p.id === v.refId) : mine;
      if (v.kind === 'paper') {
        const ids = [...new Set(list.map((p) => p.authorMembershipId))];
        const who = ids.length
          ? await tx
              .select({ membershipId: memberships.id, userId: memberships.userId, fullName: users.fullName })
              .from(memberships)
              .innerJoin(users, eq(users.id, memberships.userId))
              .where(inArray(memberships.id, ids))
          : [];
        const byMembership = new Map(who.map((w) => [w.membershipId, w]));
        for (const p of list) {
          const w = byMembership.get(p.authorMembershipId);
          if (w) rows.push({ registrationId: null, companionId: null, userId: w.userId, refId: p.id, fullName: w.fullName, title: p.title, role: 'نویسنده' });
        }
        return { e, rows };
      }
      const paperIds = list.map((p) => p.id);
      const reviews = paperIds.length
        ? await tx
            .select({ r: paperReviews, fullName: users.fullName, userId: memberships.userId })
            .from(paperReviews)
            .innerJoin(memberships, eq(memberships.id, paperReviews.reviewerMembershipId))
            .innerJoin(users, eq(users.id, memberships.userId))
            .where(and(inArray(paperReviews.paperId, paperIds), eq(paperReviews.status, 'submitted')))
        : [];
      const titles = new Map(list.map((p) => [p.id, p.title] as const));
      for (const { r, fullName, userId } of reviews) rows.push({ registrationId: null, companionId: null, userId, refId: r.id, fullName, title: titles.get(r.paperId) ?? e.title, role: 'داور' });
      return { e, rows };
    }

    // participation and workshop both start from the active registrations of the event
    const regs = await tx
      .select({ r: eventRegistrations, fullName: users.fullName })
      .from(eventRegistrations)
      .innerJoin(users, eq(users.id, eventRegistrations.userId))
      .where(and(eq(eventRegistrations.eventId, eventId), inArray(eventRegistrations.status, ['registered', 'approved', 'pending'])));
    const picked = v.registrationIds.length ? regs.filter(({ r }) => v.registrationIds.includes(r.id)) : regs;
    const ids = picked.map(({ r }) => r.id);
    const guests = v.companions && ids.length ? await tx.select().from(eventCompanions).where(inArray(eventCompanions.registrationId, ids)) : [];

    if (v.kind === 'participation') {
      const rows: Row[] = [];
      for (const { r, fullName } of picked) {
        if (v.attendedOnly && !r.attendedAt) continue;
        rows.push({ registrationId: r.id, companionId: null, userId: r.userId, refId: null, fullName, title: e.title });
      }
      for (const g of guests) {
        if (v.attendedOnly && !g.attendedAt) continue;
        rows.push({ registrationId: g.registrationId, companionId: g.id, userId: null, refId: null, fullName: g.fullName, title: e.title, role: 'همراه' });
      }
      return { e, rows };
    }

    // one workshop at a time: whoever bought it (and, if asked, actually sat in it)
    if (!v.refId) throw new AppError('VALIDATION_FAILED', { field: 'refId' });
    const [w] = await tx.select().from(eventWorkshops).where(and(eq(eventWorkshops.id, v.refId), eq(eventWorkshops.eventId, eventId))).limit(1);
    if (!w) throw new AppError('NOT_FOUND', { field: 'refId' });
    const items = ids.length
      ? await tx.select().from(registrationItems).where(and(inArray(registrationItems.registrationId, ids), eq(registrationItems.refType, 'workshop'), eq(registrationItems.refId, w.id)))
      : [];
    const seen = v.attendedOnly
      ? new Set(
          (await tx.select().from(eventCheckins).where(and(eq(eventCheckins.eventId, eventId), eq(eventCheckins.kind, 'workshop'), eq(eventCheckins.refId, w.id)))).map(
            (c) => `${c.registrationId}:${c.companionId ?? ''}`,
          ),
        )
      : null;
    const nameOfReg = new Map(picked.map(({ r, fullName }) => [r.id, { fullName, userId: r.userId }] as const));
    const nameOfGuest = new Map(guests.map((g) => [g.id, g] as const));
    const rows: Row[] = [];
    for (const i of items) {
      if (seen && !seen.has(`${i.registrationId}:${i.companionId ?? ''}`)) continue;
      if (i.companionId) {
        const g = nameOfGuest.get(i.companionId);
        if (g) rows.push({ registrationId: i.registrationId, companionId: g.id, userId: null, refId: w.id, fullName: g.fullName, title: w.title, role: 'همراه' });
      } else {
        const r = nameOfReg.get(i.registrationId);
        if (r) rows.push({ registrationId: i.registrationId, companionId: null, userId: r.userId, refId: w.id, fullName: r.fullName, title: w.title });
      }
    }
    return { e, rows };
  }

  /** How many certificates an «issue» would hand out, before it is done. */
  async preview(eventId: string, input: unknown) {
    const parsed = issueSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const { rows } = await this.candidates(tx, eventId, parsed.data);
      const already = await tx.select({ n: sql<number>`count(*)::int` }).from(certificates).where(and(eq(certificates.eventId, eventId), eq(certificates.kind, parsed.data.kind)));
      return { candidates: rows.length, issued: already[0]?.n ?? 0, names: rows.slice(0, 10).map((r) => r.fullName) };
    });
  }

  /** Issue the certificates of one kind; people who already have theirs are left as they are. */
  async issue(eventId: string, input: unknown) {
    const parsed = issueSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    const v = parsed.data;
    const ctx = requestContext.get();
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const [template] = await tx
        .select()
        .from(certificateTemplates)
        .where(and(eq(certificateTemplates.kind, v.kind), eq(certificateTemplates.active, true), or(eq(certificateTemplates.eventId, eventId), isNull(certificateTemplates.eventId))))
        .orderBy(desc(certificateTemplates.eventId))
        .limit(1);
      if (!template) throw new AppError('CERTIFICATE_TEMPLATE_MISSING');
      const { rows } = await this.candidates(tx, eventId, v);
      if (!rows.length) return { issued: 0, skipped: 0 };

      const values = rows.map((r) => ({
        tenantId: e.tenantId,
        eventId: e.id,
        kind: v.kind,
        templateId: template.id,
        registrationId: r.registrationId,
        companionId: r.companionId,
        userId: r.userId,
        refId: r.refId,
        fullName: r.fullName,
        title: r.title,
        note: v.note ?? null,
        code: trackingCode(),
        data: (r.role ? { role: r.role } : {}) as Record<string, string>,
        issuedBy: ctx.userId ?? null,
      }));
      const inserted = await tx.insert(certificates).values(values).onConflictDoNothing().returning({ id: certificates.id });
      await this.audit.record({ action: 'certificate.issued', targetType: 'event', targetId: e.id, after: { kind: v.kind, refId: v.refId ?? null, issued: inserted.length } });
      return { issued: inserted.length, skipped: rows.length - inserted.length };
    });
  }

  /** The certificates of an event, newest first. */
  async list(eventId: string, kind?: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const where = kind && (KINDS as readonly string[]).includes(kind) ? and(eq(certificates.eventId, eventId), eq(certificates.kind, kind as CertificateKind)) : eq(certificates.eventId, eventId);
      const rows = await tx.select().from(certificates).where(where).orderBy(desc(certificates.issuedAt)).limit(1000);
      return rows.map((c) => ({ id: c.id, kind: c.kind, fullName: c.fullName, title: c.title, code: c.code, issuedAt: c.issuedAt, revokedAt: c.revokedAt, role: c.data.role ?? null }));
    });
  }

  async revoke(certificateId: string, reason?: string) {
    return this.db.run(async (tx) => {
      const [c] = await tx.select().from(certificates).where(eq(certificates.id, certificateId)).limit(1);
      if (!c) throw new AppError('NOT_FOUND');
      const e = c.eventId ? await this.loadEvent(tx, c.eventId) : null;
      await this.assertManage(e?.organizerUnitId ?? null);
      await tx.update(certificates).set({ revokedAt: new Date(), revokedReason: reason?.trim() || null }).where(eq(certificates.id, c.id));
      await this.audit.record({ action: 'certificate.revoked', targetType: 'event', targetId: c.eventId ?? c.id, before: { certificateId: c.id, code: c.code }, reason });
      return { id: c.id, revoked: true };
    });
  }

  // ── the holder's side ─────────────────────────────────────────────────────

  /** Everything this person may print: their own, and their companions'. */
  async mine() {
    const ctx = requestContext.get();
    if (!ctx.userId) throw new AppError('UNAUTHENTICATED');
    const regs = await this.db.sys.select({ id: eventRegistrations.id }).from(eventRegistrations).where(eq(eventRegistrations.userId, ctx.userId));
    const regIds = regs.map((r) => r.id);
    const rows = await this.db.sys
      .select({ c: certificates, eventTitle: events.title })
      .from(certificates)
      .leftJoin(events, eq(events.id, certificates.eventId))
      .where(regIds.length ? or(eq(certificates.userId, ctx.userId), inArray(certificates.registrationId, regIds)) : eq(certificates.userId, ctx.userId))
      .orderBy(desc(certificates.issuedAt));
    return rows.map(({ c, eventTitle }) => ({ id: c.id, kind: c.kind, kindLabel: LABEL[c.kind], fullName: c.fullName, title: c.title, code: c.code, issuedAt: c.issuedAt, revokedAt: c.revokedAt, eventId: c.eventId, eventTitle }));
  }

  /** One certificate, ready to lay over its artwork and print. */
  async render(code: string) {
    const ctx = requestContext.get();
    if (!ctx.userId) throw new AppError('UNAUTHENTICATED');
    const c = await this.find(code);
    const mine =
      c.userId === ctx.userId ||
      (c.registrationId !== null &&
        (await this.db.sys.select({ id: eventRegistrations.id }).from(eventRegistrations).where(and(eq(eventRegistrations.id, c.registrationId), eq(eventRegistrations.userId, ctx.userId))).limit(1)).length > 0);
    if (!mine) throw new AppError('FORBIDDEN');
    return this.sheet(c);
  }

  /** The public check: is this code a real certificate, and whose? */
  async verify(code: string) {
    const c = await this.find(code).catch(() => null);
    if (!c) return { found: false as const };
    const [e] = c.eventId ? await this.db.sys.select({ title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, organizer: events.organizer }).from(events).where(eq(events.id, c.eventId)).limit(1) : [];
    const [t] = await this.db.sys.select({ nameFa: tenants.nameFa }).from(tenants).where(eq(tenants.id, c.tenantId)).limit(1);
    return {
      found: true as const,
      valid: !c.revokedAt,
      code: c.code,
      kind: c.kind,
      kindLabel: LABEL[c.kind],
      fullName: c.fullName,
      title: c.title,
      role: c.data.role ?? null,
      issuedAt: c.issuedAt,
      revokedAt: c.revokedAt,
      event: e ? { title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, organizer: e.organizer } : null,
      university: t?.nameFa ?? null,
    };
  }

  private async find(code: string) {
    const clean = code.trim().toUpperCase();
    const [c] = await this.db.sys.select().from(certificates).where(eq(certificates.code, clean)).limit(1);
    if (!c) throw new AppError('NOT_FOUND');
    return c;
  }

  /** The values and the design that a printed certificate is made of. */
  private async sheet(c: typeof certificates.$inferSelect) {
    const [tpl] = c.templateId ? await this.db.sys.select().from(certificateTemplates).where(eq(certificateTemplates.id, c.templateId)).limit(1) : [];
    const [e] = c.eventId ? await this.db.sys.select().from(events).where(eq(events.id, c.eventId)).limit(1) : [];
    const [t] = await this.db.sys.select({ nameFa: tenants.nameFa, slug: tenants.slug }).from(tenants).where(eq(tenants.id, c.tenantId)).limit(1);
    const date = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tehran' }).format(c.issuedAt);
    return {
      id: c.id,
      kind: c.kind,
      kindLabel: LABEL[c.kind],
      code: c.code,
      revokedAt: c.revokedAt,
      template: tpl
        ? { id: tpl.id, title: tpl.title, orientation: tpl.orientation, fields: tpl.fields, body: tpl.body, hasBackground: !!tpl.backgroundFileId, tenantSlug: t?.slug ?? null }
        : null,
      values: {
        fullName: c.fullName,
        title: c.title,
        code: c.code,
        eventTitle: e?.title ?? c.title,
        date,
        organizer: e?.organizer ?? t?.nameFa ?? '',
        note: c.note ?? '',
        role: c.data.role ?? '',
      },
    };
  }
}
