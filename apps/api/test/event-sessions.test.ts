import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, createUnit, login, registerStudent, startApp, type TenantFixture, type TestApp } from './helpers.js';

/**
 * EVT-15 — the programme: the sessions of each day, the lines inside a session, and what a
 * visitor sees of it.
 */
describe('the programme of a conference', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let unit = '';
  let ev = '';
  let day1 = '';
  let day2 = '';
  let session = '';
  let item = '';
  let visitor = '';
  const admin = () => as(tf.adminToken, tf.slug);
  const iso = (d: Date) => d.toISOString();

  beforeAll(async () => {
    t = await startApp();
    const platform = await createPlatformAdmin(t);
    tf = await createTenant(t, platform.token);
    unit = (await createUnit(t, tf, 'دانشکده فنی')).id;
    const start = new Date(Date.now() + 30 * 86_400_000);
    ev = (
      await t.http
        .post('/v1/admin/events')
        .set(admin())
        .send({ title: 'همایش برنامه', startsAt: iso(start), endsAt: iso(new Date(start.getTime() + 86_400_000)), visibility: 'public', registrationRule: { members: true } })
        .expect(201)
    ).body.id;
    const days = (
      await t.http
        .post(`/v1/admin/events/${ev}/days`)
        .set(admin())
        .send({ days: [{ day: '2027-05-10', title: 'روز اول' }, { day: '2027-05-11', title: 'روز دوم' }] })
        .expect(200)
    ).body;
    [day1, day2] = days.map((d: { id: string }) => d.id);
    const s = await registerStudent(t, tf, unit);
    await t.http.post(`/v1/admin/memberships/${s.membershipId}/approve`).set(admin()).send({}).expect(200);
    visitor = await login(t, s.mobile, s.password);
  });

  afterAll(async () => {
    await t?.close();
  });

  it('the organiser builds a session on a day of the conference', async () => {
    const body = {
      dayId: day1,
      title: 'نشست افتتاحیه',
      kind: 'ceremony',
      room: 'سالن اصلی',
      chair: 'دکتر رضایی',
      startsAt: '2027-05-10T04:30:00.000Z',
      endsAt: '2027-05-10T06:00:00.000Z',
      sort: 0,
    };
    const r = await t.http.post(`/v1/admin/events/${ev}/sessions`).set(admin()).send(body).expect(201);
    session = r.body.id;
    expect(r.body.kind).toBe('ceremony');
    expect(r.body.room).toBe('سالن اصلی');
    expect(r.body.items).toEqual([]);
  });

  it('a session that ends before it starts is refused', async () => {
    const r = await t.http
      .post(`/v1/admin/events/${ev}/sessions`)
      .set(admin())
      .send({ title: 'نشست معکوس', startsAt: '2027-05-10T08:00:00.000Z', endsAt: '2027-05-10T07:00:00.000Z' })
      .expect(400);
    expect(r.body.error.code).toBe('VALIDATION_FAILED');
    await t.http
      .post(`/v1/admin/events/${ev}/sessions`)
      .set(admin())
      .send({ title: 'نشست', dayId: '00000000-0000-4000-8000-000000000000' })
      .expect(404);
  });

  it('lines are hung inside the session and may be edited', async () => {
    const r = await t.http
      .post(`/v1/admin/sessions/${session}/items`)
      .set(admin())
      .send({ kind: 'talk', title: 'سخنرانی کلیدی', presenter: 'دکتر احمدی', affiliation: 'دانشگاه تهران', sort: 0 })
      .expect(201);
    item = r.body.id;
    expect(r.body.presenter).toBe('دکتر احمدی');
    const up = await t.http.patch(`/v1/admin/sessions/${session}/items/${item}`).set(admin()).send({ kind: 'talk', title: 'سخنرانی کلیدی (ویرایش)' }).expect(200);
    expect(up.body.title).toBe('سخنرانی کلیدی (ویرایش)');
    const list = (await t.http.get(`/v1/admin/events/${ev}/sessions`).set(admin()).expect(200)).body;
    expect(list.find((s: { id: string }) => s.id === session).items).toHaveLength(1);
  });

  it('a visitor reads the programme day by day, and never an inactive session', async () => {
    const hidden = (
      await t.http.post(`/v1/admin/events/${ev}/sessions`).set(admin()).send({ title: 'نشست پیش‌نویس', dayId: day2, active: false }).expect(201)
    ).body.id;
    const p = (await t.http.get(`/v1/events/${ev}/program`).set({ 'x-tenant': tf.slug }).expect(200)).body;
    expect(p.days).toHaveLength(2);
    expect(p.days[0].title).toBe('روز اول');
    expect(p.days[0].sessions[0].items[0].title).toBe('سخنرانی کلیدی (ویرایش)');
    expect(p.days[1].sessions).toHaveLength(0);
    await t.http.delete(`/v1/admin/events/${ev}/sessions/${hidden}`).set(admin()).expect(200);
  });

  it('only someone who may manage the event touches the programme', async () => {
    await t.http.get(`/v1/admin/events/${ev}/sessions`).set(as(visitor, tf.slug)).expect(403);
    await t.http.post(`/v1/admin/events/${ev}/sessions`).set(as(visitor, tf.slug)).send({ title: 'نشست من' }).expect(403);
    await t.http.get(`/v1/events/${ev}/program`).set({ 'x-tenant': tf.slug }).expect(200);
  });

  it('deleting a session takes its lines with it', async () => {
    await t.http.delete(`/v1/admin/events/${ev}/sessions/${session}`).set(admin()).expect(200);
    const list = (await t.http.get(`/v1/admin/events/${ev}/sessions`).set(admin()).expect(200)).body;
    expect(list.some((s: { id: string }) => s.id === session)).toBe(false);
    await t.http.patch(`/v1/admin/sessions/${session}/items/${item}`).set(admin()).send({ title: 'دوباره' }).expect(404);
  });
});
