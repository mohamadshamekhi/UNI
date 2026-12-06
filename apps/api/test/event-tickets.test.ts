import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, createUnit, login, registerStudent, startApp, type TenantFixture, type TestApp } from './helpers.js';

/**
 * EVT-10 — registration groups: each with its own price, seats, sales window and audience; a
 * discount code on top; and the invoice that comes out of the basket.
 */
describe('registration groups, discount codes and conference days', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let unit = '';
  let ev = '';
  let studentTicket = '';
  let freeTicket = '';
  const admin = () => as(tf.adminToken, tf.slug);

  /** an approved student of the university, with their own token */
  async function student() {
    const s = await registerStudent(t, tf, unit);
    await t.http.post(`/v1/admin/memberships/${s.membershipId}/approve`).set(admin()).send({}).expect(200);
    return { token: await login(t, s.mobile, s.password), userId: s.userId };
  }

  beforeAll(async () => {
    t = await startApp();
    const platform = await createPlatformAdmin(t);
    tf = await createTenant(t, platform.token);
    unit = (await createUnit(t, tf, 'دانشکده صنایع غذایی')).id;
    const start = new Date(Date.now() + 30 * 86_400_000);
    ev = (
      await t.http
        .post('/v1/admin/events')
        .set(admin())
        .send({
          title: 'سی و یکمین کنگره ملی علوم و صنایع غذایی',
          startsAt: start.toISOString(),
          endsAt: new Date(start.getTime() + 2 * 86_400_000).toISOString(),
          visibility: 'public',
          registrationRule: { members: true },
        })
        .expect(201)
    ).body.id;
    await t.http.post(`/v1/admin/events/${ev}/status`).set(admin()).send({ status: 'registration_open' }).expect(200);
  });

  afterAll(async () => {
    await t?.close();
  });

  it('a multi-day conference keeps its days, in order, and refuses a repeated one', async () => {
    const day = (n: number) => new Date(Date.now() + (30 + n) * 86_400_000).toISOString().slice(0, 10);
    await t.http
      .post(`/v1/admin/events/${ev}/days`)
      .set(admin())
      .send({ days: [{ day: day(1), title: 'روز دوم' }, { day: day(0), title: 'افتتاحیه' }] })
      .expect(200);
    const saved = (await t.http.get(`/v1/admin/events/${ev}/days`).set(admin()).expect(200)).body;
    expect(saved.map((d: { title: string }) => d.title)).toEqual(['افتتاحیه', 'روز دوم']);
    await t.http
      .post(`/v1/admin/events/${ev}/days`)
      .set(admin())
      .send({ days: [{ day: day(0) }, { day: day(0) }] })
      .expect(400);
    // the public page carries them too
    const pub = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body;
    expect(pub.days).toHaveLength(2);
  });

  it('the organiser defines groups; the event page shows price, seats and who qualifies', async () => {
    studentTicket = (
      await t.http
        .post(`/v1/admin/events/${ev}/tickets`)
        .set(admin())
        .send({ title: 'دانشجو', note: 'با کارت دانشجویی معتبر', amount: 1_500_000, capacity: 2, requiresDocs: true, eligibility: { members: true }, sort: 0 })
        .expect(201)
    ).body.id;
    freeTicket = (await t.http.post(`/v1/admin/events/${ev}/tickets`).set(admin()).send({ title: 'حامیان', amount: 0, sort: 1 }).expect(201)).body.id;
    // a group that is not on sale yet is listed but closed
    await t.http
      .post(`/v1/admin/events/${ev}/tickets`)
      .set(admin())
      .send({ title: 'آزاد', amount: 4_000_000, salesFrom: new Date(Date.now() + 10 * 86_400_000).toISOString(), sort: 2 })
      .expect(201);
    // a percentage over 100 is nonsense
    await t.http.post(`/v1/admin/events/${ev}/tickets`).set(admin()).send({ title: '', amount: 10 }).expect(400);

    const s = await student();
    const page = (await t.http.get(`/v1/events/${ev}`).set(as(s.token, tf.slug)).expect(200)).body;
    const byTitle = Object.fromEntries(page.tickets.map((x: { title: string }) => [x.title, x]));
    expect(byTitle['دانشجو']).toMatchObject({ amount: 1_500_000, remaining: 2, open: true, eligible: true, requiresDocs: true });
    expect(byTitle['آزاد'].open).toBe(false);
  });

  it('the total comes from the server: group price, then the discount code', async () => {
    await t.http
      .post(`/v1/admin/events/${ev}/discounts`)
      .set(admin())
      .send({ code: 'early1404', kind: 'percent', value: 20, maxUses: 1, ticketIds: [studentTicket] })
      .expect(201);
    const s = await student();
    const me = as(s.token, tf.slug);
    const plain = (await t.http.post(`/v1/events/${ev}/quote`).set(me).send({ ticketId: studentTicket }).expect(200)).body;
    expect(plain).toMatchObject({ subtotal: 1_500_000, discount: 0, total: 1_500_000 });
    const cheap = (await t.http.post(`/v1/events/${ev}/quote`).set(me).send({ ticketId: studentTicket, discountCode: 'EARLY1404' }).expect(200)).body;
    expect(cheap).toMatchObject({ subtotal: 1_500_000, discount: 300_000, total: 1_200_000, code: 'EARLY1404' });
    // the code belongs to the student group only, and an unknown code is refused
    await t.http.post(`/v1/events/${ev}/quote`).set(me).send({ ticketId: freeTicket, discountCode: 'EARLY1404' }).expect(409);
    await t.http.post(`/v1/events/${ev}/quote`).set(me).send({ ticketId: studentTicket, discountCode: 'NOPE' }).expect(409);
    // a group must be chosen once the event has them
    await t.http.post(`/v1/events/${ev}/quote`).set(me).send({}).expect(400);
  });

  it('registering with a paid group raises an invoice for the discounted total, once', async () => {
    const s = await student();
    const me = as(s.token, tf.slug);
    const r = (await t.http.post(`/v1/events/${ev}/registrations`).set(me).send({ answers: {}, ticketId: studentTicket, discountCode: 'early1404' }).expect(201)).body;
    expect(r.status).toBe('awaiting_payment');
    expect(r.paymentId).toBeTruthy();
    const pay = (await t.http.get(`/v1/payments/${r.paymentId}`).set(me).expect(200)).body;
    expect(pay.amount).toBe(1_200_000);
    // the code was limited to a single use
    const other = await student();
    await t.http
      .post(`/v1/events/${ev}/registrations`)
      .set(as(other.token, tf.slug))
      .send({ answers: {}, ticketId: studentTicket, discountCode: 'early1404' })
      .expect(409);
  });

  it('a free group needs no payment, and a full group turns people away', async () => {
    const s = await student();
    const free = (await t.http.post(`/v1/events/${ev}/registrations`).set(as(s.token, tf.slug)).send({ answers: {}, ticketId: freeTicket }).expect(201)).body;
    expect(free.status).toBe('registered');
    expect(free.paymentId).toBeNull();
    // the student group had two seats: one went above, one goes here, the third is turned away
    const second = await student();
    await t.http.post(`/v1/events/${ev}/registrations`).set(as(second.token, tf.slug)).send({ answers: {}, ticketId: studentTicket }).expect(201);
    const third = await student();
    await t.http.post(`/v1/events/${ev}/registrations`).set(as(third.token, tf.slug)).send({ answers: {}, ticketId: studentTicket }).expect(409);
  });

  it('a group with registrations is kept, and the organiser sees what each person paid', async () => {
    await t.http.delete(`/v1/admin/events/${ev}/tickets/${studentTicket}`).set(admin()).expect(409);
    const rows = (await t.http.get(`/v1/admin/events/${ev}/registrations`).set(admin()).expect(200)).body;
    const paid = rows.find((x: { total: number }) => x.total === 1_200_000);
    expect(paid).toMatchObject({ ticket: 'دانشجو', discountCode: 'EARLY1404', subtotal: 1_500_000, discount: 300_000 });
    const csv = await t.http.get(`/v1/admin/events/${ev}/registrations.csv`).set(admin()).expect(200);
    expect(csv.text).toContain('گروه ثبت‌نام');
    expect(csv.text).toContain('EARLY1404');
  });
});
