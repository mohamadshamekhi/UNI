import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, createUnit, login, registerStudent, startApp, type TenantFixture, type TestApp } from './helpers.js';

/**
 * EVT-13 — certificates: one design per kind, issued in bulk to the people who qualify, printed
 * by the holder, and checked by anyone against the tracking code.
 */
describe('certificates and their public verification', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let unit = '';
  let ev = '';
  let ticket = '';
  let day = '';
  let workshop = '';
  let template = '';
  let token = '';
  let regId = '';
  let myCode = '';
  const admin = () => as(tf.adminToken, tf.slug);

  beforeAll(async () => {
    t = await startApp();
    const platform = await createPlatformAdmin(t);
    tf = await createTenant(t, platform.token);
    unit = (await createUnit(t, tf, 'دانشکده علوم')).id;
    const start = new Date(Date.now() + 5 * 86_400_000);
    ev = (
      await t.http
        .post('/v1/admin/events')
        .set(admin())
        .send({
          title: 'همایش گواهینامه',
          organizer: 'دانشگاه نمونه',
          startsAt: start.toISOString(),
          endsAt: new Date(start.getTime() + 86_400_000).toISOString(),
          visibility: 'public',
          registrationRule: { members: true },
          companionsEnabled: true,
          companionFee: 0,
          companionMax: 1,
        })
        .expect(201)
    ).body.id;
    await t.http.post(`/v1/admin/events/${ev}/status`).set(admin()).send({ status: 'registration_open' }).expect(200);
    await t.http
      .post(`/v1/admin/events/${ev}/days`)
      .set(admin())
      .send({ days: [{ day: start.toISOString().slice(0, 10), title: 'روز اول' }] })
      .expect(200);
    day = (await t.http.get(`/v1/admin/events/${ev}/days`).set(admin()).expect(200)).body[0].id;
    ticket = (await t.http.post(`/v1/admin/events/${ev}/tickets`).set(admin()).send({ title: 'آزاد', amount: 0 }).expect(201)).body.id;
    workshop = (await t.http.post(`/v1/admin/events/${ev}/workshops`).set(admin()).send({ dayId: day, title: 'کارگاه آمار', amount: 0, certificate: true }).expect(201)).body.id;

    const s = await registerStudent(t, tf, unit);
    await t.http.post(`/v1/admin/memberships/${s.membershipId}/approve`).set(admin()).send({}).expect(200);
    token = await login(t, s.mobile, s.password);
    regId = (
      await t.http
        .post(`/v1/events/${ev}/registrations`)
        .set(as(token, tf.slug))
        .send({ answers: {}, basket: { ticketId: ticket, workshopIds: [workshop], companions: [{ fullName: 'نگار احمدی', relation: 'همسر' }] } })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('without a design, nothing is issued', async () => {
    const r = await t.http.post(`/v1/admin/events/${ev}/certificates/issue`).set(admin()).send({ kind: 'participation' }).expect(409);
    expect(r.body.error.code).toBe('CERTIFICATE_TEMPLATE_MISSING');
  });

  it('the organiser designs a certificate: artwork, and where each value is printed', async () => {
    template = (
      await t.http
        .post(`/v1/admin/events/${ev}/certificate-templates`)
        .set(admin())
        .send({
          kind: 'participation',
          title: 'گواهی شرکت در همایش',
          orientation: 'landscape',
          fields: [
            { key: 'fullName', x: 50, y: 45, size: 32, weight: 'bold' },
            { key: 'eventTitle', x: 50, y: 58, size: 18 },
            { key: 'code', x: 20, y: 90, size: 12, align: 'start' },
          ],
        })
        .expect(201)
    ).body.id;
    // a field outside the page, or an unknown value, is refused
    await t.http
      .post(`/v1/admin/events/${ev}/certificate-templates`)
      .set(admin())
      .send({ kind: 'workshop', title: 'نامعتبر', fields: [{ key: 'fullName', x: 120, y: 10, size: 20 }] })
      .expect(400);
    await t.http
      .post(`/v1/admin/events/${ev}/certificate-templates`)
      .set(admin())
      .send({ kind: 'workshop', title: 'نامعتبر', fields: [{ key: 'shoeSize', x: 10, y: 10, size: 20 }] })
      .expect(400);
    // saving the same kind again updates the one design of that kind
    await t.http.post(`/v1/admin/events/${ev}/certificate-templates`).set(admin()).send({ kind: 'participation', title: 'گواهی شرکت', fields: [{ key: 'fullName', x: 50, y: 50, size: 30 }] }).expect(201);
    const list = (await t.http.get(`/v1/admin/events/${ev}/certificate-templates`).set(admin()).expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: template, kind: 'participation', title: 'گواهی شرکت' });
  });

  it('only those who came through the door get one, unless the organiser says otherwise', async () => {
    const attended = (await t.http.post(`/v1/admin/events/${ev}/certificates/preview`).set(admin()).send({ kind: 'participation', attendedOnly: true }).expect(200)).body;
    expect(attended.candidates).toBe(0);
    const all = (await t.http.post(`/v1/admin/events/${ev}/certificates/preview`).set(admin()).send({ kind: 'participation', companions: true }).expect(200)).body;
    expect(all.candidates).toBe(2);

    const issued = (await t.http.post(`/v1/admin/events/${ev}/certificates/issue`).set(admin()).send({ kind: 'participation', companions: true }).expect(200)).body;
    expect(issued).toEqual({ issued: 2, skipped: 0 });
    // issuing again hands out nothing new
    const again = (await t.http.post(`/v1/admin/events/${ev}/certificates/issue`).set(admin()).send({ kind: 'participation', companions: true }).expect(200)).body;
    expect(again).toEqual({ issued: 0, skipped: 2 });

    const rows = (await t.http.get(`/v1/admin/events/${ev}/certificates`).set(admin()).expect(200)).body;
    expect(rows).toHaveLength(2);
    expect(rows.every((c: { code: string }) => /^[A-Z0-9]{3}-[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(c.code))).toBe(true);
    expect(rows.find((c: { role: string | null }) => c.role === 'همراه').fullName).toBe('نگار احمدی');
  });

  it('the holder sees theirs and their companion’s, and prints one over its design', async () => {
    const mine = (await t.http.get('/v1/me/certificates').set(as(token, tf.slug)).expect(200)).body;
    expect(mine).toHaveLength(2);
    expect(mine[0].kindLabel).toBe('گواهی شرکت');
    myCode = mine.find((c: { role?: string; fullName: string }) => c.fullName !== 'نگار احمدی').code;

    const sheet = (await t.http.get(`/v1/me/certificates/${myCode}`).set(as(token, tf.slug)).expect(200)).body;
    expect(sheet.template.fields[0]).toMatchObject({ key: 'fullName', x: 50, y: 50 });
    expect(sheet.values.eventTitle).toBe('همایش گواهینامه');
    expect(sheet.values.code).toBe(myCode);
    expect(sheet.values.organizer).toBe('دانشگاه نمونه');
    expect(sheet.values.date).toMatch(/[۰-۹]{4}$/u);
  });

  it('anyone can check a code, a stranger cannot print someone else’s, and a revoked one says so', async () => {
    const ok = (await t.http.get(`/v1/certificates/verify/${myCode.toLowerCase()}`).set({ 'x-tenant': tf.slug }).expect(200)).body;
    expect(ok).toMatchObject({ found: true, valid: true, kindLabel: 'گواهی شرکت' });
    expect(ok.event.title).toBe('همایش گواهینامه');
    const nope = (await t.http.get('/v1/certificates/verify/AAA-BBB-CCC').set({ 'x-tenant': tf.slug }).expect(200)).body;
    expect(nope).toEqual({ found: false });

    // someone else's certificate is not printable by this account
    const other = await registerStudent(t, tf, unit);
    await t.http.post(`/v1/admin/memberships/${other.membershipId}/approve`).set(admin()).send({}).expect(200);
    const otherToken = await login(t, other.mobile, other.password);
    await t.http.get(`/v1/me/certificates/${myCode}`).set(as(otherToken, tf.slug)).expect(403);

    const rows = (await t.http.get(`/v1/admin/events/${ev}/certificates`).set(admin()).expect(200)).body;
    const target = rows.find((c: { code: string }) => c.code === myCode);
    await t.http.delete(`/v1/admin/certificates/${target.id}?reason=${encodeURIComponent('اشتباه صادر شد')}`).set(admin()).expect(200);
    const revoked = (await t.http.get(`/v1/certificates/verify/${myCode}`).set({ 'x-tenant': tf.slug }).expect(200)).body;
    expect(revoked).toMatchObject({ found: true, valid: false });
    expect(revoked.revokedAt).toBeTruthy();
  });

  it('a workshop certificate goes to the people who took that workshop', async () => {
    await t.http
      .post(`/v1/admin/events/${ev}/certificate-templates`)
      .set(admin())
      .send({ kind: 'workshop', title: 'گواهی کارگاه', fields: [{ key: 'fullName', x: 50, y: 40, size: 28 }, { key: 'title', x: 50, y: 55, size: 18 }] })
      .expect(201);
    const issued = (await t.http.post(`/v1/admin/events/${ev}/certificates/issue`).set(admin()).send({ kind: 'workshop', refId: workshop }).expect(200)).body;
    expect(issued.issued).toBe(1);
    const rows = (await t.http.get(`/v1/admin/events/${ev}/certificates?kind=workshop`).set(admin()).expect(200)).body;
    expect(rows[0].title).toBe('کارگاه آمار');
    // a design still in use cannot be deleted
    const list = (await t.http.get(`/v1/admin/events/${ev}/certificate-templates`).set(admin()).expect(200)).body;
    const w = list.find((x: { kind: string }) => x.kind === 'workshop');
    const del = await t.http.delete(`/v1/admin/events/${ev}/certificate-templates/${w.id}`).set(admin()).expect(409);
    expect(del.body.error.code).toBe('CERTIFICATE_TEMPLATE_IN_USE');
  });
});
