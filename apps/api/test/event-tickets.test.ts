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
    const r = (await t.http.post(`/v1/events/${ev}/registrations`).set(me).send({ answers: {}, basket: { ticketId: studentTicket, discountCode: 'early1404' } }).expect(201)).body;
    expect(r.status).toBe('awaiting_payment');
    expect(r.paymentId).toBeTruthy();
    const pay = (await t.http.get(`/v1/payments/${r.paymentId}`).set(me).expect(200)).body;
    expect(pay.amount).toBe(1_200_000);
    // the code was limited to a single use
    const other = await student();
    await t.http
      .post(`/v1/events/${ev}/registrations`)
      .set(as(other.token, tf.slug))
      .send({ answers: {}, basket: { ticketId: studentTicket, discountCode: 'early1404' } })
      .expect(409);
  });

  it('a free group needs no payment, and a full group turns people away', async () => {
    const s = await student();
    const free = (await t.http.post(`/v1/events/${ev}/registrations`).set(as(s.token, tf.slug)).send({ answers: {}, basket: { ticketId: freeTicket } }).expect(201)).body;
    expect(free.status).toBe('registered');
    expect(free.paymentId).toBeNull();
    // the student group had two seats: one went above, one goes here, the third is turned away
    const second = await student();
    await t.http.post(`/v1/events/${ev}/registrations`).set(as(second.token, tf.slug)).send({ answers: {}, basket: { ticketId: studentTicket } }).expect(201);
    const third = await student();
    await t.http.post(`/v1/events/${ev}/registrations`).set(as(third.token, tf.slug)).send({ answers: {}, basket: { ticketId: studentTicket } }).expect(409);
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

/**
 * EVT-11 — the rest of the basket: a workshop on a given day, the meals and beds of that day,
 * and the companions a participant brings. One invoice still comes out of it.
 */
describe('workshops, the day’s extras and companions', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let unit = '';
  let ev = '';
  let ticket = '';
  let day = '';
  let workshop = '';
  let lunch = '';
  let bed = '';
  const admin = () => as(tf.adminToken, tf.slug);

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
    const start = new Date(Date.now() + 40 * 86_400_000);
    ev = (
      await t.http
        .post('/v1/admin/events')
        .set(admin())
        .send({
          title: 'کنگره دو روزه',
          startsAt: start.toISOString(),
          endsAt: new Date(start.getTime() + 86_400_000).toISOString(),
          visibility: 'public',
          registrationRule: { members: true },
          companionsEnabled: true,
          companionFee: 500_000,
          companionMax: 2,
        })
        .expect(201)
    ).body.id;
    await t.http.post(`/v1/admin/events/${ev}/status`).set(admin()).send({ status: 'registration_open' }).expect(200);
    const d = start.toISOString().slice(0, 10);
    await t.http.post(`/v1/admin/events/${ev}/days`).set(admin()).send({ days: [{ day: d, title: 'روز اول' }] }).expect(200);
    day = (await t.http.get(`/v1/admin/events/${ev}/days`).set(admin()).expect(200)).body[0].id;
    ticket = (await t.http.post(`/v1/admin/events/${ev}/tickets`).set(admin()).send({ title: 'آزاد', amount: 2_000_000 }).expect(201)).body.id;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('the organiser hangs a workshop and the day’s meals off a day of the conference', async () => {
    workshop = (
      await t.http
        .post(`/v1/admin/events/${ev}/workshops`)
        .set(admin())
        .send({ dayId: day, title: 'کارگاه طیف‌سنجی', presenter: 'دکتر شاهوی', room: 'سالن ۲', capacity: 1, amount: 800_000, certificate: true })
        .expect(201)
    ).body.id;
    lunch = (await t.http.post(`/v1/admin/events/${ev}/addons`).set(admin()).send({ dayId: day, kind: 'meal', title: 'ناهار روز اول', amount: 300_000, maxQty: 4 }).expect(201)).body.id;
    bed = (await t.http.post(`/v1/admin/events/${ev}/addons`).set(admin()).send({ dayId: day, kind: 'accommodation', title: 'اسکان شب اول', amount: 1_200_000, forCompanions: false }).expect(201)).body.id;
    // a workshop that ends before it starts is nonsense
    await t.http
      .post(`/v1/admin/events/${ev}/workshops`)
      .set(admin())
      .send({ title: 'نامعتبر', startsAt: new Date(Date.now() + 86_400_000).toISOString(), endsAt: new Date().toISOString() })
      .expect(400);
    const page = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body;
    expect(page.workshops[0]).toMatchObject({ title: 'کارگاه طیف‌سنجی', remaining: 1, certificate: true, dayId: day });
    expect(page.addons.map((a: { title: string }) => a.title)).toEqual(['ناهار روز اول', 'اسکان شب اول']);
    expect(page.companions).toMatchObject({ enabled: true, fee: 500_000, max: 2 });
  });

  it('the quote adds up the group, the workshop, the meals and every companion', async () => {
    const s = await student();
    const q = (
      await t.http
        .post(`/v1/events/${ev}/quote`)
        .set(as(s.token, tf.slug))
        .send({
          ticketId: ticket,
          workshopIds: [workshop],
          addons: [{ id: lunch, qty: 2 }],
          companions: [{ fullName: 'مریم رضایی', relation: 'همسر', addons: [{ id: lunch }] }],
        })
        .expect(200)
    ).body;
    // 2,000,000 + 800,000 + 2×300,000 + 500,000 (companion) + 300,000 (their lunch)
    expect(q.total).toBe(4_200_000);
    expect(q.lines).toHaveLength(5);
    // a bed is not for companions, and more than maxQty of a meal is refused
    await t.http
      .post(`/v1/events/${ev}/quote`)
      .set(as(s.token, tf.slug))
      .send({ ticketId: ticket, companions: [{ fullName: 'مریم رضایی', addons: [{ id: bed }] }] })
      .expect(409);
    await t.http.post(`/v1/events/${ev}/quote`).set(as(s.token, tf.slug)).send({ ticketId: ticket, addons: [{ id: lunch, qty: 9 }] }).expect(400);
    // three companions, where two are allowed
    await t.http
      .post(`/v1/events/${ev}/quote`)
      .set(as(s.token, tf.slug))
      .send({ ticketId: ticket, companions: [{ fullName: 'الف ب' }, { fullName: 'ج د' }, { fullName: 'ه و' }] })
      .expect(409);
  });

  it('registering keeps the basket, names the companions and invoices the whole of it', async () => {
    const s = await student();
    const me = as(s.token, tf.slug);
    const r = (
      await t.http
        .post(`/v1/events/${ev}/registrations`)
        .set(me)
        .send({
          answers: {},
          basket: { ticketId: ticket, workshopIds: [workshop], addons: [{ id: lunch, qty: 2 }], companions: [{ fullName: 'مریم رضایی', relation: 'همسر', addons: [{ id: lunch }] }] },
        })
        .expect(201)
    ).body;
    expect(r.status).toBe('awaiting_payment');
    expect((await t.http.get(`/v1/payments/${r.paymentId}`).set(me).expect(200)).body.amount).toBe(4_200_000);
    const rows = (await t.http.get(`/v1/admin/events/${ev}/registrations`).set(admin()).expect(200)).body;
    const mine = rows.find((x: { id: string }) => x.id === r.id);
    expect(mine.companions[0]).toMatchObject({ fullName: 'مریم رضایی', relation: 'همسر' });
    expect(mine.companions[0].code).toBeTruthy();
    expect(mine.items.filter((i: { refType: string }) => i.refType === 'addon')).toHaveLength(2);
    const csv = await t.http.get(`/v1/admin/events/${ev}/registrations.csv`).set(admin()).expect(200);
    expect(csv.text).toContain('کارگاه طیف‌سنجی');
    expect(csv.text).toContain('مریم رضایی');
  });

  it('the workshop had one seat: the next person is turned away, and it cannot be deleted', async () => {
    const s = await student();
    await t.http
      .post(`/v1/events/${ev}/registrations`)
      .set(as(s.token, tf.slug))
      .send({ answers: {}, basket: { ticketId: ticket, workshopIds: [workshop] } })
      .expect(409);
    await t.http.delete(`/v1/admin/events/${ev}/workshops/${workshop}`).set(admin()).expect(409);
    // without the workshop the same person gets in
    const plain = (await t.http.post(`/v1/events/${ev}/registrations`).set(as(s.token, tf.slug)).send({ answers: {}, basket: { ticketId: ticket } }).expect(201)).body;
    expect(plain.status).toBe('awaiting_payment');
  });
});
