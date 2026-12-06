import { Injectable } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { DbService, type Executor } from '../../database/db.service.js';
import { eventDays, eventSessions, events, memberships, papers, sessionItems, users } from '../../database/schema.js';
import { AclService } from '../acl/acl.service.js';
import { AuditService } from '../audit/audit.service.js';

/**
 * EVT-15 — the programme of a conference: the sessions of each day and the lines inside them.
 * A line may point at an accepted paper, so the programme and the papers stay one thing.
 */

const KINDS = ['ceremony', 'talk', 'panel', 'poster', 'workshop', 'break', 'other'] as const;
const ITEM_KINDS = ['paper', 'talk', 'break', 'other'] as const;
const when = z.string().datetime({ offset: true });

export const sessionSchema = z
  .object({
    dayId: z.string().uuid().nullish(),
    title: z.string().trim().min(2).max(200),
    kind: z.enum(KINDS).default('talk'),
    room: z.string().trim().max(120).nullish(),
    chair: z.string().trim().max(300).nullish(),
    description: z.string().trim().max(2000).nullish(),
    startsAt: when.nullish(),
    endsAt: when.nullish(),
    onlineUrl: z.string().trim().url().max(500).nullish(),
    active: z.boolean().default(true),
    sort: z.number().int().min(0).max(999).default(0),
  })
  .strict()
  .refine((v) => !v.startsAt || !v.endsAt || new Date(v.endsAt) > new Date(v.startsAt), { path: ['endsAt'] });

export const sessionItemSchema = z
  .object({
    paperId: z.string().uuid().nullish(),
    kind: z.enum(ITEM_KINDS).default('paper'),
    title: z.string().trim().min(2).max(300),
    presenter: z.string().trim().max(200).nullish(),
    affiliation: z.string().trim().max(200).nullish(),
    startsAt: when.nullish(),
    endsAt: when.nullish(),
    note: z.string().trim().max(500).nullish(),
    sort: z.number().int().min(0).max(999).default(0),
  })
  .strict()
  .refine((v) => !v.startsAt || !v.endsAt || new Date(v.endsAt) > new Date(v.startsAt), { path: ['endsAt'] });

@Injectable()
export class SessionsService {
  constructor(
    private readonly db: DbService,
    private readonly acl: AclService,
    private readonly audit: AuditService,
  ) {}

  private async loadEvent(tx: Executor, eventId: string) {
    const [e] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
    if (!e) throw new AppError('NOT_FOUND');
    return e;
  }

  private async assertManage(unitId: string | null) {
    if (!(await this.acl.has('event.manage', { unitId }))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
  }

  private async withItems(tx: Executor, eventId: string, onlyActive: boolean) {
    const rows = await tx
      .select()
      .from(eventSessions)
      .where(onlyActive ? and(eq(eventSessions.eventId, eventId), eq(eventSessions.active, true)) : eq(eventSessions.eventId, eventId))
      .orderBy(asc(eventSessions.sort), asc(eventSessions.startsAt));
    const ids = rows.map((s) => s.id);
    const items = ids.length ? await tx.select().from(sessionItems).where(inArray(sessionItems.sessionId, ids)).orderBy(asc(sessionItems.sort), asc(sessionItems.startsAt)) : [];
    return rows.map((s) => ({ ...s, items: items.filter((i) => i.sessionId === s.id) }));
  }

  /** The organiser's own view: every session, inactive ones included. */
  async list(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      return this.withItems(tx, eventId, false);
    });
  }

  /** The programme as a visitor reads it: by day, and then what has no day of its own. */
  async program(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      const [days, sessions] = await Promise.all([
        tx.select().from(eventDays).where(eq(eventDays.eventId, eventId)).orderBy(asc(eventDays.day)),
        this.withItems(tx, eventId, true),
      ]);
      return {
        event: { id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, location: e.location },
        days: [
          ...days.map((d) => ({ id: d.id, day: d.day, title: d.title, sessions: sessions.filter((s) => s.dayId === d.id) })),
          ...(sessions.some((s) => !s.dayId) ? [{ id: null, day: null, title: 'بدون روز مشخص', sessions: sessions.filter((s) => !s.dayId) }] : []),
        ].filter((d) => d.sessions.length || d.id),
      };
    });
  }

  async saveSession(eventId: string, input: unknown, sessionId?: string) {
    const parsed = sessionSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    const v = parsed.data;
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      if (v.dayId) {
        const [d] = await tx.select({ id: eventDays.id }).from(eventDays).where(and(eq(eventDays.id, v.dayId), eq(eventDays.eventId, eventId))).limit(1);
        if (!d) throw new AppError('NOT_FOUND', { field: 'dayId' });
      }
      const values = {
        tenantId: e.tenantId,
        eventId: e.id,
        dayId: v.dayId ?? null,
        title: v.title,
        kind: v.kind,
        room: v.room ?? null,
        chair: v.chair ?? null,
        description: v.description ?? null,
        startsAt: v.startsAt ? new Date(v.startsAt) : null,
        endsAt: v.endsAt ? new Date(v.endsAt) : null,
        onlineUrl: v.onlineUrl ?? null,
        active: v.active,
        sort: v.sort,
      };
      const [row] = sessionId
        ? await tx
            .update(eventSessions)
            .set({ ...values, updatedAt: new Date() })
            .where(and(eq(eventSessions.id, sessionId), eq(eventSessions.eventId, e.id)))
            .returning()
        : await tx.insert(eventSessions).values(values).returning();
      if (!row) throw new AppError('NOT_FOUND');
      await this.audit.record({ action: sessionId ? 'event.session.updated' : 'event.session.created', targetType: 'event', targetId: e.id, after: { sessionId: row.id, title: row.title } });
      return { ...row, items: sessionId ? await tx.select().from(sessionItems).where(eq(sessionItems.sessionId, row.id)) : [] };
    });
  }

  async removeSession(eventId: string, sessionId: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const [s] = await tx.select().from(eventSessions).where(and(eq(eventSessions.id, sessionId), eq(eventSessions.eventId, e.id))).limit(1);
      if (!s) throw new AppError('NOT_FOUND');
      await tx.delete(eventSessions).where(eq(eventSessions.id, s.id));
      await this.audit.record({ action: 'event.session.removed', targetType: 'event', targetId: e.id, before: { sessionId: s.id, title: s.title } });
      return { id: s.id, status: 'deleted' as const };
    });
  }

  async saveItem(sessionId: string, input: unknown, itemId?: string) {
    const parsed = sessionItemSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    const v = parsed.data;
    return this.db.run(async (tx) => {
      const [s] = await tx.select().from(eventSessions).where(eq(eventSessions.id, sessionId)).limit(1);
      if (!s) throw new AppError('NOT_FOUND');
      const e = await this.loadEvent(tx, s.eventId);
      await this.assertManage(e.organizerUnitId);
      if (v.paperId) {
        const [p] = await tx.select({ id: papers.id }).from(papers).where(and(eq(papers.id, v.paperId), eq(papers.eventId, s.eventId))).limit(1);
        if (!p) throw new AppError('NOT_FOUND', { field: 'paperId' });
      }
      const values = {
        tenantId: s.tenantId,
        sessionId: s.id,
        paperId: v.paperId ?? null,
        kind: v.kind,
        title: v.title,
        presenter: v.presenter ?? null,
        affiliation: v.affiliation ?? null,
        startsAt: v.startsAt ? new Date(v.startsAt) : null,
        endsAt: v.endsAt ? new Date(v.endsAt) : null,
        note: v.note ?? null,
        sort: v.sort,
      };
      const [row] = itemId
        ? await tx.update(sessionItems).set(values).where(and(eq(sessionItems.id, itemId), eq(sessionItems.sessionId, s.id))).returning()
        : await tx.insert(sessionItems).values(values).returning();
      if (!row) throw new AppError('NOT_FOUND');
      return row;
    });
  }

  async removeItem(sessionId: string, itemId: string) {
    return this.db.run(async (tx) => {
      const [s] = await tx.select().from(eventSessions).where(eq(eventSessions.id, sessionId)).limit(1);
      if (!s) throw new AppError('NOT_FOUND');
      const e = await this.loadEvent(tx, s.eventId);
      await this.assertManage(e.organizerUnitId);
      const [i] = await tx.select().from(sessionItems).where(and(eq(sessionItems.id, itemId), eq(sessionItems.sessionId, s.id))).limit(1);
      if (!i) throw new AppError('NOT_FOUND');
      await tx.delete(sessionItems).where(eq(sessionItems.id, i.id));
      return { id: i.id, status: 'deleted' as const };
    });
  }

  /** Accepted papers of this conference, to hang on a session without typing them again. */
  async acceptedPapers(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      await this.assertManage(e.organizerUnitId);
      const rows = await tx
        .select({ id: papers.id, title: papers.title, presentation: papers.presentation, author: users.fullName })
        .from(papers)
        .leftJoin(memberships, eq(memberships.id, papers.authorMembershipId))
        .leftJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(papers.eventId, eventId), inArray(papers.status, ['accepted', 'accepted_conditional'])))
        .orderBy(asc(papers.title));
      return rows;
    });
  }
}
