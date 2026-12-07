import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, createUnit, login, nextMobile, registerStudent, setPasswordViaReset, startApp, sysPool, type TenantFixture, type TestApp } from './helpers.js';

/** Phase 6 — «مدیر محور»: a review role assigned on one track manages that track's papers only. */
describe('paper track managers', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let roles: { id: string; key: string }[];
  let unit = '';
  let chief = ''; // tenant-wide review manager
  let trackMgr = { token: '', membershipId: '' };
  let authorToken = '';
  let trackA = '';
  let trackB = '';
  let paperA = '';
  let paperB = '';
  const pool = sysPool();
  const admin = () => as(tf.adminToken, tf.slug);
  const role = (key: string) => roles.find((r) => r.key === key)!.id;

  async function staff(fullName: string) {
    const mobile = nextMobile();
    const inv = await t.http.post('/v1/admin/memberships/invite').set(admin()).send({ kind: 'staff', fullName, mobile, unitId: unit }).expect(201);
    await setPasswordViaReset(t, mobile, 'Person#Pass123');
    return { token: await login(t, mobile, 'Person#Pass123'), membershipId: inv.body.membershipId as string };
  }
  async function paper(trackId: string) {
    const d = await t.http.post('/v1/papers').set(as(authorToken, tf.slug)).send({ trackId, title: 'مقاله', degree: 'msc' }).expect(201);
    const doc = await PDFDocument.create();
    doc.addPage().drawText('x');
    const file = await t.http.post('/v1/files').set(as(authorToken, tf.slug)).field('purpose', 'paper_manuscript').attach('file', Buffer.from(await doc.save()), 'm.pdf').expect(201);
    await t.http.post(`/v1/papers/${d.body.id}/submit`).set(as(authorToken, tf.slug)).send({ manuscriptFileId: file.body.id }).expect(200);
    return d.body.id as string;
  }

  beforeAll(async () => {
    t = await startApp();
    const platform = await createPlatformAdmin(t);
    tf = await createTenant(t, platform.token);
    unit = (await createUnit(t, tf, 'دانشکده فنی')).id;
    roles = (await t.http.get('/v1/admin/roles').set(admin())).body;
    const c = await staff('مدیر کل داوری');
    await t.http.post('/v1/admin/role-assignments').set(admin()).send({ membershipId: c.membershipId, roleId: role('review_manager'), scopeType: 'tenant' }).expect(201);
    chief = c.token;
    trackA = (await t.http.post('/v1/admin/paper-tracks').set(as(chief, tf.slug)).send({ nameFa: 'محور الف', reviewMode: 'open' }).expect(201)).body.id;
    trackB = (await t.http.post('/v1/admin/paper-tracks').set(as(chief, tf.slug)).send({ nameFa: 'محور ب', reviewMode: 'open' }).expect(201)).body.id;
    trackMgr = await staff('مدیر محور الف');
    const s = await registerStudent(t, tf, unit);
    await t.http.post(`/v1/admin/memberships/${s.membershipId}/approve`).set(admin()).send({}).expect(200);
    authorToken = await login(t, s.mobile, s.password);
    paperA = await paper(trackA);
    paperB = await paper(trackB);
  });

  afterAll(async () => {
    await pool.end();
    await t.close();
  });

  it('a role is assigned on an existing track only', async () => {
    const bad = await t.http
      .post('/v1/admin/role-assignments')
      .set(admin())
      .send({ membershipId: trackMgr.membershipId, roleId: role('review_manager'), scopeType: 'paper_track', scopeId: '00000000-0000-4000-8000-000000000000' })
      .expect(400);
    expect(bad.body.error.code).toBe('SCOPE_INVALID');
    await t.http.post('/v1/admin/role-assignments').set(admin()).send({ membershipId: trackMgr.membershipId, roleId: role('review_manager'), scopeType: 'paper_track', scopeId: trackA }).expect(201);
    const list = await t.http.get('/v1/admin/paper-tracks/managers').set(as(chief, tf.slug)).expect(200);
    expect(list.body).toEqual([expect.objectContaining({ trackId: trackA, membershipId: trackMgr.membershipId, fullName: 'مدیر محور الف' })]);
  });

  it('the track manager sees and handles papers of the own track only', async () => {
    const mine = as(trackMgr.token, tf.slug);
    const list = await t.http.get('/v1/admin/papers').set(mine).expect(200);
    const ids = (list.body.items as { id: string }[]).map((x) => x.id);
    expect(ids).toContain(paperA);
    expect(ids).not.toContain(paperB);

    await t.http.get(`/v1/admin/papers/${paperA}`).set(mine).expect(200);
    await t.http.get(`/v1/admin/papers/${paperB}`).set(mine).expect(404);
    await t.http.post(`/v1/admin/papers/${paperB}/screen`).set(mine).send({ decision: 'send_to_review' }).expect(403);
    await t.http.post(`/v1/admin/papers/${paperA}/screen`).set(mine).send({ decision: 'send_to_review' }).expect(200);

    // the own track may be edited; another track or a new one may not
    await t.http.patch(`/v1/admin/paper-tracks/${trackA}`).set(mine).send({ reviewerDays: 20 }).expect(200);
    await t.http.patch(`/v1/admin/paper-tracks/${trackB}`).set(mine).send({ reviewerDays: 20 }).expect(403);
    await t.http.post('/v1/admin/paper-tracks').set(mine).send({ nameFa: 'محور تازه', reviewMode: 'open' }).expect(403);
  });

  it('the tenant-wide manager still handles every track', async () => {
    const list = await t.http.get('/v1/admin/papers').set(as(chief, tf.slug)).expect(200);
    const ids = (list.body.items as { id: string }[]).map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining([paperA, paperB]));
    await t.http.post(`/v1/admin/papers/${paperB}/screen`).set(as(chief, tf.slug)).send({ decision: 'send_to_review' }).expect(200);
  });

  it('only the managers of the paper track are told about a new submission', async () => {
    const userOf = async (membershipId: string) => (await pool.query('select user_id from memberships where id = $1', [membershipId])).rows[0].user_id as string;
    const mgrUser = await userOf(trackMgr.membershipId);
    const p = await paper(trackB);
    const chiefUser = (await pool.query(`select m.user_id from role_assignments ra join memberships m on m.id = ra.membership_id where ra.scope_type = 'tenant' and ra.tenant_id = m.tenant_id and m.tenant_id = (select tenant_id from papers where id = $1) and ra.role_id = $2`, [p, role('review_manager')])).rows[0].user_id as string;
    await t.flush();
    const users = (await pool.query(`select user_id from notifications where link like $1`, [`%${p}%`])).rows.map((r: { user_id: string }) => r.user_id);
    expect(users).toContain(chiefUser);
    expect(users).not.toContain(mgrUser);
  });
});
