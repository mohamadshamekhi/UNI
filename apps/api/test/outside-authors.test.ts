import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, createUnit, login, nextMobile, otpFrom, PNG, registerStudent, startApp, sysPool, uniq, type TenantFixture, type TestApp } from './helpers.js';

/** Calls for papers open to everyone: people with no membership send papers as outside authors. */
describe('outside authors (calls for papers open to everyone)', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let unit = '';
  let openCall = '';
  let membersCall = '';
  const pool = sysPool();
  const admin = () => as(tf.adminToken, tf.slug);
  const pdf = async () => {
    const d = await PDFDocument.create();
    d.addPage().drawText('outside author');
    return Buffer.from(await d.save());
  };

  async function event(title: string, paperRule: Record<string, unknown>) {
    const track = (await t.http.post('/v1/admin/paper-tracks').set(admin()).send({ nameFa: uniq('track'), reviewMode: 'double_blind' }).expect(201)).body.id;
    const start = new Date(Date.now() + 30 * 86_400_000);
    const r = await t.http
      .post('/v1/admin/events')
      .set(admin())
      .send({ title, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 86_400_000).toISOString(), visibility: 'public', registrationRule: { members: true }, paperTrackId: track, paperRule })
      .expect(201);
    await t.http.post(`/v1/admin/events/${r.body.id}/status`).set(admin()).send({ status: 'registration_open' }).expect(200);
    await t.http.post(`/v1/admin/events/${r.body.id}/paper-call`).set(admin()).send({ approve: true }).expect(200);
    return r.body.id as string;
  }

  async function account(fullName = 'نویسنده بیرونی') {
    const mobile = nextMobile();
    await t.http.post('/v1/auth/otp/request').set({ 'x-tenant': tf.slug }).send({ mobile, purpose: 'register' }).expect(202);
    const { body: proof } = await t.http.post('/v1/auth/otp/verify').send({ mobile, purpose: 'register', code: otpFrom(t, mobile) }).expect(200);
    const res = await t.http.post('/v1/accounts').set({ 'x-tenant': tf.slug }).send({ mobileProof: proof.proof, fullName, password: 'Outside#Pass1', acceptTerms: true });
    return { res, mobile, token: res.status === 201 ? await login(t, mobile, 'Outside#Pass1') : '' };
  }

  beforeAll(async () => {
    t = await startApp();
    const platform = await createPlatformAdmin(t);
    tf = await createTenant(t, platform.token);
    unit = (await createUnit(t, tf, 'دانشکده علوم')).id;
    openCall = await event('همایش باز', { anyone: true });
    membersCall = await event('همایش اعضا', { members: true });
  });
  afterAll(async () => {
    await pool.end();
    await t.close();
  });

  it('anyone can make an account with just a verified mobile — no membership, no review', async () => {
    const a = await account();
    expect(a.res.status).toBe(201);
    const memberships = await pool.query('select 1 from memberships where user_id = $1', [a.res.body.userId]);
    expect(memberships.rowCount).toBe(0);
    // they can already open the paper form (tracks) and an empty "my papers"
    await t.http.get('/v1/paper-tracks').set(as(a.token, tf.slug)).expect(200);
    expect((await t.http.get('/v1/me/papers').set(as(a.token, tf.slug)).expect(200)).body).toEqual([]);
    await t.http.get('/v1/paper-tracks').set({ 'x-tenant': tf.slug }).expect(401);
    // the same mobile cannot make a second account
    const again = await t.http.post('/v1/auth/otp/request').set({ 'x-tenant': tf.slug }).send({ mobile: a.mobile, purpose: 'register' });
    if (again.status === 202) {
      const { body: proof } = await t.http.post('/v1/auth/otp/verify').send({ mobile: a.mobile, purpose: 'register', code: otpFrom(t, a.mobile) }).expect(200);
      const dup = await t.http.post('/v1/accounts').set({ 'x-tenant': tf.slug }).send({ mobileProof: proof.proof, fullName: 'تکراری', password: 'Outside#Pass1', acceptTerms: true }).expect(409);
      expect(dup.body.error.code).toBe('ACCOUNT_EXISTS');
    }
  });

  it('an outside author sends a paper to an open call and becomes an "author" — not a member', async () => {
    const a = await account('نویسنده مستقل');
    const view = await t.http.get(`/v1/events/${openCall}`).set(as(a.token, tf.slug)).expect(200);
    expect(view.body.callForPapers).toMatchObject({ eligible: true, openToAll: true });

    const d = await t.http.post('/v1/papers').set(as(a.token, tf.slug)).send({ eventId: openCall, title: 'مقاله‌ای از بیرون', degree: 'phd' }).expect(201);
    const f = await t.http.post('/v1/files').set(as(a.token, tf.slug)).field('purpose', 'paper_manuscript').attach('file', await pdf(), 'paper.pdf').expect(201);
    const s = await t.http.post(`/v1/papers/${d.body.id}/submit`).set(as(a.token, tf.slug)).send({ manuscriptFileId: f.body.id }).expect(200);
    expect(s.body.trackingCode).toMatch(/^P-/);
    const mine = await t.http.get('/v1/me/papers').set(as(a.token, tf.slug)).expect(200);
    expect(JSON.stringify(mine.body)).toContain(d.body.id);
    const m = await pool.query('select kind, status from memberships where user_id = $1', [a.res.body.userId]);
    expect(m.rows).toEqual([{ kind: 'guest', status: 'author' }]);

    // a second paper reuses the same author row
    await t.http.post('/v1/papers').set(as(a.token, tf.slug)).send({ eventId: openCall, title: 'مقاله دوم', degree: 'phd' }).expect(201);
    expect((await pool.query('select 1 from memberships where user_id = $1', [a.res.body.userId])).rowCount).toBe(1);

    // the organisers see it like any other paper
    const list = await t.http.get(`/v1/admin/papers?eventId=${openCall}`).set(admin()).expect(200);
    expect(list.body.items.map((p: { id: string }) => p.id)).toContain(d.body.id);
    // and can find the outside author among the memberships
    const authors = await t.http.get('/v1/admin/memberships?status=author').set(admin()).expect(200);
    expect(JSON.stringify(authors.body)).toContain('نویسنده مستقل');
  });

  it('an outside author gets no member rights', async () => {
    const a = await account();
    await t.http.post('/v1/papers').set(as(a.token, tf.slug)).send({ eventId: openCall, title: 'برای عضویت نیست', degree: 'msc' }).expect(201);
    // member-only routes stay closed
    const cases = await t.http.get('/v1/cases/request-types').set(as(a.token, tf.slug)).expect(403);
    expect(cases.body.error.code).toBe('MEMBERSHIP_REQUIRED');
    // member-only calls and member-only event registration stay closed too
    const res = await t.http.post('/v1/papers').set(as(a.token, tf.slug)).send({ eventId: membersCall, title: 'فقط اعضا', degree: 'msc' }).expect(403);
    expect(res.body.error.code).toBe('CALL_FOR_PAPERS_NOT_ELIGIBLE');
    const view = await t.http.get(`/v1/events/${membersCall}`).set(as(a.token, tf.slug)).expect(200);
    expect(view.body.registration.eligible).toBe(false);
    expect(view.body.callForPapers.eligible).toBe(false);
  });

  it('without an open call, a person with no membership cannot send a paper', async () => {
    const a = await account();
    const res = await t.http.post('/v1/papers').set(as(a.token, tf.slug)).send({ eventId: membersCall, title: 'بدون عضویت', degree: 'msc' }).expect(403);
    expect(res.body.error.code).toBe('MEMBERSHIP_REQUIRED');
    expect((await pool.query('select 1 from memberships where user_id = $1', [a.res.body.userId])).rowCount).toBe(0);
  });

  it('an applicant still in review may send to an open call under their request', async () => {
    const s = await registerStudent(t, tf, unit);
    const token = await login(t, s.mobile, s.password);
    await t.http.post('/v1/papers').set(as(token, tf.slug)).send({ eventId: openCall, title: 'از متقاضی عضویت', degree: 'msc' }).expect(201);
    const m = await pool.query('select status from memberships where user_id = $1', [s.userId]);
    expect(m.rows).toEqual([{ status: 'pending_review' }]);
  });

  it('applying for membership later turns the author row into a request', async () => {
    const a = await account();
    await t.http.post('/v1/papers').set(as(a.token, tf.slug)).send({ eventId: openCall, title: 'قبل از عضویت', degree: 'msc' }).expect(201);
    const before = (await pool.query('select id from memberships where user_id = $1', [a.res.body.userId])).rows[0].id;
    const doc = await t.http.post('/v1/files').set(as(a.token, tf.slug)).field('purpose', 'membership_document').attach('file', PNG, 'card.png').expect(201);
    const applied = await t.http
      .post('/v1/memberships/apply')
      .set(as(a.token, tf.slug))
      .send({ kind: 'student', unitId: unit, memberNo: uniq('m'), profile: { degree: 'msc' }, documentFileIds: [doc.body.id] })
      .expect(201);
    expect(applied.body.status).toBe('pending_review');
    const after = await pool.query('select id, kind, status from memberships where user_id = $1', [a.res.body.userId]);
    expect(after.rows).toEqual([{ id: before, kind: 'student', status: 'pending_review' }]);
  });
});
