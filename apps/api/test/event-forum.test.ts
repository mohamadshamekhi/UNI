import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, createUnit, login, registerStudent, startApp, type TenantFixture, type TestApp } from './helpers.js';

/**
 * EVT-14 — the conference forum: who may write in it, how a question is answered, and what the
 * organiser can do about a post that should not be there.
 */
describe('the conference forum', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let unit = '';
  let ev = '';
  let ticket = '';
  let member = '';
  let outsider = '';
  let topic = '';
  let reply = '';
  const admin = () => as(tf.adminToken, tf.slug);

  async function student() {
    const s = await registerStudent(t, tf, unit);
    await t.http.post(`/v1/admin/memberships/${s.membershipId}/approve`).set(admin()).send({}).expect(200);
    return login(t, s.mobile, s.password);
  }

  beforeAll(async () => {
    t = await startApp();
    const platform = await createPlatformAdmin(t);
    tf = await createTenant(t, platform.token);
    unit = (await createUnit(t, tf, 'دانشکده علوم')).id;
    const start = new Date(Date.now() + 20 * 86_400_000);
    ev = (
      await t.http
        .post('/v1/admin/events')
        .set(admin())
        .send({ title: 'همایش گفتگو', startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 86_400_000).toISOString(), visibility: 'public', registrationRule: { members: true } })
        .expect(201)
    ).body.id;
    await t.http.post(`/v1/admin/events/${ev}/status`).set(admin()).send({ status: 'registration_open' }).expect(200);
    ticket = (await t.http.post(`/v1/admin/events/${ev}/tickets`).set(admin()).send({ title: 'آزاد', amount: 0 }).expect(201)).body.id;

    member = await student();
    outsider = await student();
    await t.http.post(`/v1/events/${ev}/registrations`).set(as(member, tf.slug)).send({ answers: {}, basket: { ticketId: ticket } }).expect(201);
  });

  afterAll(async () => {
    await t?.close();
  });

  it('while the forum is off, nobody can even look', async () => {
    const r = await t.http.get(`/v1/events/${ev}/forum/topics`).set(as(member, tf.slug)).expect(409);
    expect(r.body.error.code).toBe('FORUM_CLOSED');
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ forumEnabled: true }).expect(200);
    const page = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body;
    expect(page.forum).toEqual({ enabled: true, writers: 'registered' });
  });

  it('only those registered may write; everyone registered may read', async () => {
    const mine = (await t.http.get(`/v1/events/${ev}/forum/topics`).set(as(member, tf.slug)).expect(200)).body;
    expect(mine.can).toEqual({ write: true, moderate: false });
    const theirs = (await t.http.get(`/v1/events/${ev}/forum/topics`).set(as(outsider, tf.slug)).expect(200)).body;
    expect(theirs.can.write).toBe(false);
    const denied = await t.http.post(`/v1/events/${ev}/forum/topics`).set(as(outsider, tf.slug)).send({ title: 'سلام', body: 'یک پرسش دارم' }).expect(403);
    expect(denied.body.error.code).toBe('FORUM_NOT_A_MEMBER');

    topic = (
      await t.http
        .post(`/v1/events/${ev}/forum/topics`)
        .set(as(member, tf.slug))
        .send({ title: 'مهلت ارسال مقاله تمدید می‌شود؟', body: 'سلام، آیا مهلت ارسال مقالات تمدید خواهد شد؟', category: 'مقالات' })
        .expect(201)
    ).body.id;
    // the organiser may open the forum to every member of the university instead
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ forumWriters: 'members' }).expect(200);
    const now = (await t.http.get(`/v1/events/${ev}/forum/topics`).set(as(outsider, tf.slug)).expect(200)).body;
    expect(now.can.write).toBe(true);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ forumWriters: 'registered' }).expect(200);

    const list = (await t.http.get(`/v1/events/${ev}/forum/topics?query=${encodeURIComponent('مهلت')}`).set(as(member, tf.slug)).expect(200)).body;
    expect(list.topics).toHaveLength(1);
    expect(list.categories).toEqual([{ name: 'مقالات', count: 1 }]);
  });

  it('the secretariat answers with a badge, the asker marks the answer, and likes are counted', async () => {
    reply = (await t.http.post(`/v1/forum/topics/${topic}/posts`).set(admin()).send({ body: 'بله، تا پایان آذر تمدید شد.' }).expect(201)).body.id;
    const thread = (await t.http.get(`/v1/forum/topics/${topic}`).set(as(member, tf.slug)).expect(200)).body;
    expect(thread.topic.replyCount).toBe(1);
    expect(thread.posts[0]).toMatchObject({ official: true, isAnswer: false, likeCount: 0, liked: false });

    const liked = (await t.http.post(`/v1/forum/posts/${reply}/like`).set(as(member, tf.slug)).expect(200)).body;
    expect(liked).toEqual({ liked: true, likeCount: 1 });
    const unliked = (await t.http.post(`/v1/forum/posts/${reply}/like`).set(as(member, tf.slug)).expect(200)).body;
    expect(unliked).toEqual({ liked: false, likeCount: 0 });
    await t.http.post(`/v1/forum/posts/${reply}/like`).set(as(member, tf.slug)).expect(200);

    // the one who asked decides what answered it; a bystander does not
    await t.http.post(`/v1/forum/posts/${reply}/answer`).set(as(outsider, tf.slug)).send({ isAnswer: true }).expect(403);
    await t.http.post(`/v1/forum/posts/${reply}/answer`).set(as(member, tf.slug)).send({ isAnswer: true }).expect(200);
    const after = (await t.http.get(`/v1/forum/topics/${topic}`).set(as(member, tf.slug)).expect(200)).body;
    expect(after.posts[0]).toMatchObject({ isAnswer: true, likeCount: 1, liked: true });
    expect(after.topic.viewCount).toBeGreaterThan(0);
  });

  it('a locked topic takes no more replies, and a pinned one comes first', async () => {
    const second = (await t.http.post(`/v1/events/${ev}/forum/topics`).set(as(member, tf.slug)).send({ title: 'محل برگزاری کجاست؟', body: 'آدرس دقیق را می‌خواهم.' }).expect(201)).body.id;
    await t.http.patch(`/v1/admin/forum/topics/${second}`).set(admin()).send({ pinned: true, locked: true }).expect(200);
    const list = (await t.http.get(`/v1/events/${ev}/forum/topics`).set(as(member, tf.slug)).expect(200)).body;
    expect(list.topics[0].id).toBe(second);
    const locked = await t.http.post(`/v1/forum/topics/${second}/posts`).set(as(member, tf.slug)).send({ body: 'من هم همین را می‌پرسم.' }).expect(409);
    expect(locked.body.error.code).toBe('FORUM_TOPIC_LOCKED');
    // the organiser still may write in it
    await t.http.post(`/v1/forum/topics/${second}/posts`).set(admin()).send({ body: 'آدرس در صفحه‌ی همایش آمده است.' }).expect(201);
  });

  it('what is reported reaches the organiser, who keeps it or takes it down', async () => {
    const bad = (await t.http.post(`/v1/forum/topics/${topic}/posts`).set(as(member, tf.slug)).send({ body: 'متن نامناسب برای آزمایش' }).expect(201)).body.id;
    await t.http.post(`/v1/forum/posts/${bad}/report`).set(as(outsider, tf.slug)).send({ reason: 'توهین‌آمیز است' }).expect(200);
    // the same person reports it once
    await t.http.post(`/v1/forum/posts/${bad}/report`).set(as(outsider, tf.slug)).send({ reason: 'دوباره' }).expect(200);

    const reports = (await t.http.get(`/v1/admin/events/${ev}/forum/reports`).set(admin()).expect(200)).body;
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ status: 'open', reason: 'توهین‌آمیز است' });

    await t.http.post(`/v1/admin/forum/reports/${reports[0].id}`).set(admin()).send({ action: 'removed' }).expect(200);
    const thread = (await t.http.get(`/v1/forum/topics/${topic}`).set(as(member, tf.slug)).expect(200)).body;
    expect(thread.posts.some((p: { id: string }) => p.id === bad)).toBe(false);
    // the organiser still sees it, marked as hidden
    const asAdmin = (await t.http.get(`/v1/forum/topics/${topic}`).set(admin()).expect(200)).body;
    expect(asAdmin.posts.find((p: { id: string }) => p.id === bad).hidden).toBe(true);

    const summary = (await t.http.get(`/v1/admin/events/${ev}/forum`).set(admin()).expect(200)).body;
    expect(summary).toMatchObject({ enabled: true, writers: 'registered', openReports: 0 });
    expect(summary.topics).toBe(2);
  });

  it('an author may correct their own words, and delete them', async () => {
    const mine = (await t.http.post(`/v1/forum/topics/${topic}/posts`).set(as(member, tf.slug)).send({ body: 'ممنون از پاسختان' }).expect(201)).body.id;
    await t.http.patch(`/v1/forum/posts/${mine}`).set(as(member, tf.slug)).send({ body: 'ممنون از پاسخ شما 🙏' }).expect(200);
    await t.http.patch(`/v1/forum/posts/${mine}`).set(as(outsider, tf.slug)).send({ body: 'دست‌کاری' }).expect(403);
    const thread = (await t.http.get(`/v1/forum/topics/${topic}`).set(as(member, tf.slug)).expect(200)).body;
    const edited = thread.posts.find((p: { id: string }) => p.id === mine);
    expect(edited.body).toBe('ممنون از پاسخ شما 🙏');
    expect(edited.editedAt).toBeTruthy();
    await t.http.delete(`/v1/forum/posts/${mine}`).set(as(member, tf.slug)).expect(200);
    const after = (await t.http.get(`/v1/forum/topics/${topic}`).set(as(member, tf.slug)).expect(200)).body;
    expect(after.posts.some((p: { id: string }) => p.id === mine)).toBe(false);
  });
});
