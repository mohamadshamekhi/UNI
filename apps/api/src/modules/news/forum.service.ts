import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { requestContext } from '../../common/context/request-context.js';
import { AppError } from '../../common/errors/app-error.js';
import { DbService, type Executor } from '../../database/db.service.js';
import {
  eventRegistrations,
  events,
  forumLikes,
  forumPosts,
  forumReports,
  forumTopics,
  users,
} from '../../database/schema.js';
import { AclService } from '../acl/acl.service.js';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

/**
 * EVT-14 — the conference forum. Participants ask and answer, the secretariat replies with a
 * badge of its own, and the organiser pins, locks, hides and works through what people report.
 * Everything is plain text: no markup is stored, so nothing can be injected into a page.
 */

const ACTIVE_REG = ['registered', 'pending', 'approved'] as const;
/** how long an author may still edit their own words */
const EDIT_WINDOW_MS = 30 * 60_000;

export const topicSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    body: z.string().trim().min(2).max(5000),
    category: z.string().trim().max(60).nullish(),
  })
  .strict();

export const postSchema = z
  .object({
    body: z.string().trim().min(2).max(5000),
    parentId: z.string().uuid().nullish(),
  })
  .strict();

export const reportSchema = z.object({ reason: z.string().trim().min(2).max(500) }).strict();

@Injectable()
export class ForumService {
  constructor(
    private readonly db: DbService,
    private readonly acl: AclService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  private me() {
    const ctx = requestContext.get();
    if (!ctx.userId) throw new AppError('UNAUTHENTICATED');
    return { userId: ctx.userId, tenantId: ctx.tenant!.id };
  }

  private async loadEvent(tx: Executor, eventId: string) {
    const [e] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
    if (!e) throw new AppError('NOT_FOUND');
    return e;
  }

  private async canModerate(organizerUnitId: string | null) {
    return this.acl.has('event.manage', { unitId: organizerUnitId });
  }

  /** May this person read the forum, write in it, and moderate it? */
  private async access(tx: Executor, eventId: string) {
    const me = this.me();
    const e = await this.loadEvent(tx, eventId);
    if (!e.forumEnabled) throw new AppError('FORUM_CLOSED');
    const moderator = await this.canModerate(e.organizerUnitId);
    const [reg] = await tx
      .select({ id: eventRegistrations.id })
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.eventId, e.id), eq(eventRegistrations.userId, me.userId), inArray(eventRegistrations.status, [...ACTIVE_REG])))
      .limit(1);
    const write = moderator || (e.forumWriters === 'registered' ? !!reg : true);
    return { e, me, moderator, write, registered: !!reg };
  }

  private assertWrite(a: { write: boolean }) {
    if (!a.write) throw new AppError('FORUM_NOT_A_MEMBER');
  }

  // ── topics ────────────────────────────────────────────────────────────────

  /** The topics of a conference, pinned ones first, then by the latest reply. */
  async topics(eventId: string, q: { query?: string; category?: string; mine?: boolean }) {
    return this.db.run(async (tx) => {
      const a = await this.access(tx, eventId);
      const where = [eq(forumTopics.eventId, eventId)];
      if (!a.moderator) where.push(eq(forumTopics.hidden, false));
      if (q.category) where.push(eq(forumTopics.category, q.category));
      if (q.mine) where.push(eq(forumTopics.authorUserId, a.me.userId));
      if (q.query?.trim()) where.push(or(ilike(forumTopics.title, `%${q.query.trim()}%`), ilike(forumTopics.body, `%${q.query.trim()}%`))!);
      const rows = await tx
        .select({ t: forumTopics, fullName: users.fullName })
        .from(forumTopics)
        .innerJoin(users, eq(users.id, forumTopics.authorUserId))
        .where(and(...where))
        .orderBy(desc(forumTopics.pinned), desc(sql`coalesce(${forumTopics.lastReplyAt}, ${forumTopics.createdAt})`))
        .limit(200);
      const categories = (
        await tx
          .select({ category: forumTopics.category, n: sql<number>`count(*)::int` })
          .from(forumTopics)
          .where(and(eq(forumTopics.eventId, eventId), eq(forumTopics.hidden, false)))
          .groupBy(forumTopics.category)
      ).filter((c) => c.category);
      return {
        can: { write: a.write, moderate: a.moderator },
        categories: categories.map((c) => ({ name: c.category!, count: c.n })),
        topics: rows.map(({ t, fullName }) => this.topicRow(t, fullName)),
      };
    });
  }

  private topicRow(t: typeof forumTopics.$inferSelect, fullName: string) {
    return {
      id: t.id,
      title: t.title,
      body: t.body,
      category: t.category,
      author: fullName,
      official: t.official,
      pinned: t.pinned,
      locked: t.locked,
      hidden: t.hidden,
      replyCount: t.replyCount,
      viewCount: t.viewCount,
      lastReplyAt: t.lastReplyAt,
      createdAt: t.createdAt,
    };
  }

  async createTopic(eventId: string, input: unknown) {
    const parsed = topicSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    const v = parsed.data;
    return this.db.run(async (tx) => {
      const a = await this.access(tx, eventId);
      this.assertWrite(a);
      const [t] = await tx
        .insert(forumTopics)
        .values({
          tenantId: a.e.tenantId,
          eventId: a.e.id,
          title: v.title,
          body: v.body,
          category: v.category?.trim() || null,
          authorUserId: a.me.userId,
          official: a.moderator,
        })
        .returning();
      await this.outbox.emit('event.forum.topic', { eventId: a.e.id, topicId: t!.id }, `event.forum.topic:${t!.id}`, a.e.tenantId, tx);
      return { id: t!.id };
    });
  }

  /** One topic with its replies; reading it counts as a view. */
  async topic(topicId: string) {
    return this.db.run(async (tx) => {
      const [t] = await tx.select().from(forumTopics).where(eq(forumTopics.id, topicId)).limit(1);
      if (!t) throw new AppError('NOT_FOUND');
      const a = await this.access(tx, t.eventId);
      if (t.hidden && !a.moderator) throw new AppError('NOT_FOUND');
      await tx.update(forumTopics).set({ viewCount: sql`${forumTopics.viewCount} + 1` }).where(eq(forumTopics.id, t.id));
      const [author] = await tx.select({ fullName: users.fullName }).from(users).where(eq(users.id, t.authorUserId)).limit(1);
      const posts = await tx
        .select({ p: forumPosts, fullName: users.fullName })
        .from(forumPosts)
        .innerJoin(users, eq(users.id, forumPosts.authorUserId))
        .where(and(eq(forumPosts.topicId, t.id), a.moderator ? sql`true` : eq(forumPosts.hidden, false)))
        .orderBy(asc(forumPosts.createdAt));
      const liked = posts.length
        ? new Set(
            (
              await tx
                .select({ postId: forumLikes.postId })
                .from(forumLikes)
                .where(and(eq(forumLikes.userId, a.me.userId), inArray(forumLikes.postId, posts.map(({ p }) => p.id))))
            ).map((l) => l.postId),
          )
        : new Set<string>();
      const now = Date.now();
      return {
        can: { write: a.write && !t.locked, moderate: a.moderator },
        topic: { ...this.topicRow(t, author?.fullName ?? '—'), isMine: t.authorUserId === a.me.userId },
        posts: posts.map(({ p, fullName }) => ({
          id: p.id,
          parentId: p.parentId,
          body: p.body,
          author: fullName,
          official: p.official,
          isAnswer: p.isAnswer,
          hidden: p.hidden,
          likeCount: p.likeCount,
          liked: liked.has(p.id),
          isMine: p.authorUserId === a.me.userId,
          editable: p.authorUserId === a.me.userId && now - p.createdAt.getTime() < EDIT_WINDOW_MS,
          createdAt: p.createdAt,
          editedAt: p.editedAt,
        })),
      };
    });
  }

  // ── posts ─────────────────────────────────────────────────────────────────

  async reply(topicId: string, input: unknown) {
    const parsed = postSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: parsed.error.issues[0]?.path.join('.') });
    const v = parsed.data;
    return this.db.run(async (tx) => {
      const [t] = await tx.select().from(forumTopics).where(eq(forumTopics.id, topicId)).limit(1);
      if (!t) throw new AppError('NOT_FOUND');
      const a = await this.access(tx, t.eventId);
      this.assertWrite(a);
      if (t.locked && !a.moderator) throw new AppError('FORUM_TOPIC_LOCKED');
      if (t.hidden) throw new AppError('NOT_FOUND');
      let parentId: string | null = null;
      if (v.parentId) {
        const [parent] = await tx.select().from(forumPosts).where(and(eq(forumPosts.id, v.parentId), eq(forumPosts.topicId, t.id))).limit(1);
        if (!parent) throw new AppError('NOT_FOUND', { field: 'parentId' });
        // one level only: a reply to a reply belongs to the same first post
        parentId = parent.parentId ?? parent.id;
      }
      const [p] = await tx
        .insert(forumPosts)
        .values({ tenantId: t.tenantId, topicId: t.id, parentId, body: v.body, authorUserId: a.me.userId, official: a.moderator })
        .returning();
      await tx
        .update(forumTopics)
        .set({ replyCount: sql`${forumTopics.replyCount} + 1`, lastReplyAt: p!.createdAt })
        .where(eq(forumTopics.id, t.id));
      await this.outbox.emit('event.forum.reply', { eventId: t.eventId, topicId: t.id, postId: p!.id }, `event.forum.reply:${p!.id}`, t.tenantId, tx);
      return { id: p!.id };
    });
  }

  /** An author may correct their own words for half an hour; a moderator at any time. */
  async editPost(postId: string, input: unknown) {
    const parsed = postSchema.pick({ body: true }).safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: 'body' });
    return this.db.run(async (tx) => {
      const { p, t, a } = await this.post(tx, postId);
      const mine = p.authorUserId === a.me.userId;
      if (!mine && !a.moderator) throw new AppError('FORBIDDEN');
      if (mine && !a.moderator && Date.now() - p.createdAt.getTime() > EDIT_WINDOW_MS) throw new AppError('FORUM_EDIT_WINDOW_PASSED');
      if (t.locked && !a.moderator) throw new AppError('FORUM_TOPIC_LOCKED');
      await tx.update(forumPosts).set({ body: parsed.data.body, editedAt: new Date(), updatedAt: new Date() }).where(eq(forumPosts.id, p.id));
      return { id: p.id };
    });
  }

  async removePost(postId: string) {
    return this.db.run(async (tx) => {
      const { p, t, a } = await this.post(tx, postId);
      const mine = p.authorUserId === a.me.userId;
      if (!mine && !a.moderator) throw new AppError('FORBIDDEN');
      await tx.delete(forumPosts).where(eq(forumPosts.id, p.id));
      await tx.update(forumTopics).set({ replyCount: sql`greatest(${forumTopics.replyCount} - 1, 0)` }).where(eq(forumTopics.id, t.id));
      if (!mine) await this.audit.record({ action: 'event.forum.post.removed', targetType: 'event', targetId: t.eventId, before: { postId: p.id } });
      return { id: p.id, status: 'deleted' as const };
    });
  }

  /** Like, or take the like back. */
  async like(postId: string) {
    return this.db.run(async (tx) => {
      const { p, a } = await this.post(tx, postId);
      const [existing] = await tx.select().from(forumLikes).where(and(eq(forumLikes.postId, p.id), eq(forumLikes.userId, a.me.userId))).limit(1);
      if (existing) {
        await tx.delete(forumLikes).where(and(eq(forumLikes.postId, p.id), eq(forumLikes.userId, a.me.userId)));
        await tx.update(forumPosts).set({ likeCount: sql`greatest(${forumPosts.likeCount} - 1, 0)` }).where(eq(forumPosts.id, p.id));
        return { liked: false, likeCount: Math.max(p.likeCount - 1, 0) };
      }
      await tx.insert(forumLikes).values({ tenantId: p.tenantId, postId: p.id, userId: a.me.userId });
      await tx.update(forumPosts).set({ likeCount: sql`${forumPosts.likeCount} + 1` }).where(eq(forumPosts.id, p.id));
      return { liked: true, likeCount: p.likeCount + 1 };
    });
  }

  /** The asker, or the secretariat, marks the reply that settled the question. */
  async markAnswer(postId: string, answer: boolean) {
    return this.db.run(async (tx) => {
      const { p, t, a } = await this.post(tx, postId);
      if (t.authorUserId !== a.me.userId && !a.moderator) throw new AppError('FORBIDDEN');
      if (answer) await tx.update(forumPosts).set({ isAnswer: false }).where(eq(forumPosts.topicId, t.id));
      await tx.update(forumPosts).set({ isAnswer: answer }).where(eq(forumPosts.id, p.id));
      return { id: p.id, isAnswer: answer };
    });
  }

  private async post(tx: Executor, postId: string) {
    const [p] = await tx.select().from(forumPosts).where(eq(forumPosts.id, postId)).limit(1);
    if (!p) throw new AppError('NOT_FOUND');
    const [t] = await tx.select().from(forumTopics).where(eq(forumTopics.id, p.topicId)).limit(1);
    if (!t) throw new AppError('NOT_FOUND');
    const a = await this.access(tx, t.eventId);
    return { p, t, a };
  }

  // ── reporting and moderation ──────────────────────────────────────────────

  async report(target: { topicId?: string; postId?: string }, input: unknown) {
    const parsed = reportSchema.safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', { field: 'reason' });
    return this.db.run(async (tx) => {
      let eventId: string;
      if (target.postId) {
        const { t } = await this.post(tx, target.postId);
        eventId = t.eventId;
      } else {
        const [t] = await tx.select().from(forumTopics).where(eq(forumTopics.id, target.topicId!)).limit(1);
        if (!t) throw new AppError('NOT_FOUND');
        eventId = t.eventId;
      }
      const a = await this.access(tx, eventId);
      const [row] = await tx
        .insert(forumReports)
        .values({
          tenantId: a.e.tenantId,
          eventId,
          topicId: target.topicId ?? null,
          postId: target.postId ?? null,
          reporterUserId: a.me.userId,
          reason: parsed.data.reason,
        })
        .onConflictDoNothing()
        .returning({ id: forumReports.id });
      return { id: row?.id ?? null, reported: true };
    });
  }

  /** Moderation from the panel: pin, lock, hide a topic, or delete it outright. */
  async moderateTopic(topicId: string, patch: { pinned?: boolean; locked?: boolean; hidden?: boolean }) {
    return this.db.run(async (tx) => {
      const [t] = await tx.select().from(forumTopics).where(eq(forumTopics.id, topicId)).limit(1);
      if (!t) throw new AppError('NOT_FOUND');
      const e = await this.loadEvent(tx, t.eventId);
      if (!(await this.canModerate(e.organizerUnitId))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
      const [row] = await tx
        .update(forumTopics)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(forumTopics.id, t.id))
        .returning();
      await this.audit.record({ action: 'event.forum.topic.moderated', targetType: 'event', targetId: t.eventId, before: { pinned: t.pinned, locked: t.locked, hidden: t.hidden }, after: { topicId: t.id, ...patch } });
      return { id: row!.id, pinned: row!.pinned, locked: row!.locked, hidden: row!.hidden };
    });
  }

  async removeTopic(topicId: string) {
    return this.db.run(async (tx) => {
      const [t] = await tx.select().from(forumTopics).where(eq(forumTopics.id, topicId)).limit(1);
      if (!t) throw new AppError('NOT_FOUND');
      const e = await this.loadEvent(tx, t.eventId);
      const mine = t.authorUserId === requestContext.get().userId;
      if (!mine && !(await this.canModerate(e.organizerUnitId))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
      await tx.delete(forumTopics).where(eq(forumTopics.id, t.id));
      if (!mine) await this.audit.record({ action: 'event.forum.topic.removed', targetType: 'event', targetId: t.eventId, before: { topicId: t.id, title: t.title } });
      return { id: t.id, status: 'deleted' as const };
    });
  }

  async hidePost(postId: string, hidden: boolean) {
    return this.db.run(async (tx) => {
      const [p] = await tx.select().from(forumPosts).where(eq(forumPosts.id, postId)).limit(1);
      if (!p) throw new AppError('NOT_FOUND');
      const [t] = await tx.select().from(forumTopics).where(eq(forumTopics.id, p.topicId)).limit(1);
      const e = await this.loadEvent(tx, t!.eventId);
      if (!(await this.canModerate(e.organizerUnitId))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
      await tx.update(forumPosts).set({ hidden, updatedAt: new Date() }).where(eq(forumPosts.id, p.id));
      await this.audit.record({ action: hidden ? 'event.forum.post.hidden' : 'event.forum.post.shown', targetType: 'event', targetId: t!.eventId, after: { postId: p.id } });
      return { id: p.id, hidden };
    });
  }

  /** What people reported, for the organiser to work through. */
  async reports(eventId: string, status = 'open') {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      if (!(await this.canModerate(e.organizerUnitId))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
      const rows = await tx
        .select({ r: forumReports, reporter: users.fullName, topicTitle: forumTopics.title, postBody: forumPosts.body })
        .from(forumReports)
        .innerJoin(users, eq(users.id, forumReports.reporterUserId))
        .leftJoin(forumTopics, eq(forumTopics.id, forumReports.topicId))
        .leftJoin(forumPosts, eq(forumPosts.id, forumReports.postId))
        .where(status === 'all' ? eq(forumReports.eventId, eventId) : and(eq(forumReports.eventId, eventId), eq(forumReports.status, status as 'open' | 'kept' | 'removed')))
        .orderBy(desc(forumReports.createdAt))
        .limit(200);
      return rows.map(({ r, reporter, topicTitle, postBody }) => ({
        id: r.id,
        status: r.status,
        reason: r.reason,
        reporter,
        topicId: r.topicId,
        postId: r.postId,
        target: topicTitle ?? postBody ?? '—',
        createdAt: r.createdAt,
      }));
    });
  }

  /** Close a report: keep what was written, or take it down with it. */
  async handleReport(reportId: string, action: 'kept' | 'removed') {
    const me = this.me();
    return this.db.run(async (tx) => {
      const [r] = await tx.select().from(forumReports).where(eq(forumReports.id, reportId)).limit(1);
      if (!r) throw new AppError('NOT_FOUND');
      const e = await this.loadEvent(tx, r.eventId);
      if (!(await this.canModerate(e.organizerUnitId))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
      if (action === 'removed') {
        if (r.postId) await tx.update(forumPosts).set({ hidden: true }).where(eq(forumPosts.id, r.postId));
        if (r.topicId) await tx.update(forumTopics).set({ hidden: true }).where(eq(forumTopics.id, r.topicId));
      }
      await tx.update(forumReports).set({ status: action, handledBy: me.userId, handledAt: new Date() }).where(eq(forumReports.id, r.id));
      await this.audit.record({ action: 'event.forum.report.handled', targetType: 'event', targetId: r.eventId, after: { reportId: r.id, action } });
      return { id: r.id, status: action };
    });
  }

  /** A moderator's overview: how busy the forum is and what is waiting. */
  async summary(eventId: string) {
    return this.db.run(async (tx) => {
      const e = await this.loadEvent(tx, eventId);
      if (!(await this.canModerate(e.organizerUnitId))) throw new AppError('FORBIDDEN', { permission: 'event.manage' });
      const [{ topics }] = (await tx.execute<{ topics: number }>(sql`select count(*)::int as topics from forum_topics where event_id = ${eventId}`)).rows as [{ topics: number }];
      const [{ posts }] = (await tx.execute<{ posts: number }>(sql`select count(*)::int as posts from forum_posts p join forum_topics t on t.id = p.topic_id where t.event_id = ${eventId}`)).rows as [{ posts: number }];
      const [{ open }] = (await tx.execute<{ open: number }>(sql`select count(*)::int as open from forum_reports where event_id = ${eventId} and status = 'open'`)).rows as [{ open: number }];
      const unanswered = (
        await tx
          .select({ id: forumTopics.id })
          .from(forumTopics)
          .leftJoin(forumPosts, and(eq(forumPosts.topicId, forumTopics.id), eq(forumPosts.hidden, false)))
          .where(and(eq(forumTopics.eventId, eventId), eq(forumTopics.hidden, false), isNull(forumPosts.id)))
      ).length;
      return { enabled: e.forumEnabled, writers: e.forumWriters, topics, posts, openReports: open, unanswered };
    });
  }
}
