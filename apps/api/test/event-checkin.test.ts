import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, createUnit, login, registerStudent, startApp, type TenantFixture, type TestApp } from './helpers.js';

/**
 * EVT-12 — the entry badge and the door: every participant and every companion carries a code,
 * the gate reads it once a day, and a workshop seat or a meal is given out exactly as often as
 * it was bought.
 */
describe('entry badges and check-in at the door', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let unit = '';
  let ev = '';
  let ticket = '';
  let day = '';
  let workshop = '';
  let lunch = '';
  let bed = '';
  let token = '';
  let myCode = '';
  let guestCode = '';
  const admin = () => as(tf.adminToken, tf.slug);

  beforeAll(async () => {
    t = await startApp();
    const platform = await createPlatformAdmin(t);
    tf = await createTenant(t, platform.token);
    unit = (await createUnit(t, tf, 'دانشکده علوم')).id;
    const start = new Date(Date.now() + 10 * 86_400_000);
    ev = (
      await t.http
        .post('/v1/admin/events')
        .set(admin())
        .send({
          title: 'همایش ورود و حضور',
          startsAt: start.toISOString(),
          endsAt: new Date(start.getTime() + 86_400_000).toISOString(),
          visibility: 'public',
          registrationRule: { members: true },
          companionsEnabled: true,
          companionFee: 0,
          companionMax: 2,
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
    // everything free, so the registration is active at once and the door is what we test
    ticket = (await t.http.post(`/v1/admin/events/${ev}/tickets`).set(admin()).send({ title: 'آزاد', amount: 0 }).expect(201)).body.id;
    workshop = (await t.http.post(`/v1/admin/events/${ev}/workshops`).set(admin()).send({ dayId: day, title: 'کارگاه ایمنی', amount: 0, capacity: 10 }).expect(201)).body.id;
    lunch = (await t.http.post(`/v1/admin/events/${ev}/addons`).set(admin()).send({ dayId: day, kind: 'meal', title: 'ناهار روز اول', amount: 0, maxQty: 4 }).expect(201)).body.id;
    bed = (await t.http.post(`/v1/admin/events/${ev}/addons`).set(admin()).send({ dayId: day, kind: 'accommodation', title: 'اسکان شب اول', amount: 0, forCompanions: false }).expect(201)).body.id;

    const s = await registerStudent(t, tf, unit);
    await t.http.post(`/v1/admin/memberships/${s.membershipId}/approve`).set(admin()).send({}).expect(200);
    token = await login(t, s.mobile, s.password);
    await t.http
      .post(`/v1/events/${ev}/registrations`)
      .set(as(token, tf.slug))
      .send({
        answers: {},
        basket: {
          ticketId: ticket,
          workshopIds: [workshop],
          addons: [{ id: lunch, qty: 2 }],
          companions: [{ fullName: 'سارا کریمی', relation: 'همسر', addons: [{ id: lunch }] }],
        },
      })
      .expect(201);
  });

  afterAll(async () => {
    await t?.close();
  });

  it('the participant gets a badge for themselves and one for each companion', async () => {
    const b = (await t.http.get(`/v1/events/${ev}/badge`).set(as(token, tf.slug)).expect(200)).body;
    expect(b.event.title).toBe('همایش ورود و حضور');
    expect(b.people).toHaveLength(2);
    const [me, guest] = b.people;
    expect(me).toMatchObject({ kind: 'participant', ticket: 'آزاد', enteredToday: false });
    expect(me.workshops[0]).toMatchObject({ id: workshop, title: 'کارگاه ایمنی', used: 0 });
    expect(me.addons[0]).toMatchObject({ id: lunch, qty: 2, used: 0, kind: 'meal' });
    expect(guest).toMatchObject({ kind: 'companion', fullName: 'سارا کریمی', subtitle: 'همسر', ticket: null });
    expect(guest.addons).toHaveLength(1);
    expect(me.code).toMatch(/^[A-Z0-9]{6,8}$/);
    expect(guest.code).not.toBe(me.code);
    myCode = me.code;
    guestCode = guest.code;
  });

  it('a scan names the person behind the code, and an unknown code is refused', async () => {
    const r = (await t.http.post(`/v1/admin/events/${ev}/scan`).set(admin()).send({ code: myCode.toLowerCase() }).expect(200)).body;
    expect(r.person.kind).toBe('participant');
    expect(r.active).toBe(true);
    const g = (await t.http.post(`/v1/admin/events/${ev}/scan`).set(admin()).send({ code: guestCode }).expect(200)).body;
    expect(g.person.fullName).toBe('سارا کریمی');
    const bad = await t.http.post(`/v1/admin/events/${ev}/scan`).set(admin()).send({ code: 'NOPE1234' }).expect(404);
    expect(bad.body.error.code).toBe('BADGE_NOT_FOUND');
  });

  it('the gate lets a badge through once a day and marks attendance', async () => {
    await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: myCode, kind: 'entry' }).expect(200);
    const again = await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: myCode, kind: 'entry' }).expect(409);
    expect(again.body.error.code).toBe('CHECKIN_ALREADY_DONE');
    await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: guestCode, kind: 'entry' }).expect(200);
    const regs = (await t.http.get(`/v1/admin/events/${ev}/registrations`).set(admin()).expect(200)).body;
    expect(regs[0].attendedAt).toBeTruthy();
    expect(regs[0].companions[0].attendedAt).toBeTruthy();
    const b = (await t.http.get(`/v1/events/${ev}/badge`).set(as(token, tf.slug)).expect(200)).body;
    expect(b.people[0].enteredToday).toBe(true);
  });

  it('a workshop seat is given once, a meal as many times as it was bought', async () => {
    await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: myCode, kind: 'workshop', refId: workshop }).expect(200);
    await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: myCode, kind: 'workshop', refId: workshop }).expect(409);
    // two lunches were bought: two are served, the third is not
    await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: myCode, kind: 'addon', refId: lunch }).expect(200);
    await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: myCode, kind: 'addon', refId: lunch }).expect(200);
    await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: myCode, kind: 'addon', refId: lunch }).expect(409);
    // the companion's own lunch is counted apart from the participant's
    await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: guestCode, kind: 'addon', refId: lunch }).expect(200);
    const b = (await t.http.get(`/v1/events/${ev}/badge`).set(as(token, tf.slug)).expect(200)).body;
    expect(b.people[0].addons[0].used).toBe(2);
    expect(b.people[0].workshops[0].used).toBe(1);
    expect(b.people[1].addons[0].used).toBe(1);
  });

  it('nothing is handed out that was not bought', async () => {
    const r = await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: myCode, kind: 'addon', refId: bed }).expect(409);
    expect(r.body.error.code).toBe('CHECKIN_NOT_ENTITLED');
    const g = await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: guestCode, kind: 'workshop', refId: workshop }).expect(409);
    expect(g.body.error.code).toBe('CHECKIN_NOT_ENTITLED');
  });

  it('the door keeps a log, a mistaken scan can be undone, and badges print in one sheet', async () => {
    const log = (await t.http.get(`/v1/admin/events/${ev}/checkins`).set(admin()).expect(200)).body;
    expect(log.length).toBeGreaterThanOrEqual(6);
    expect(new Date(log[0].at).getTime()).toBeGreaterThanOrEqual(new Date(log[1].at).getTime());
    const entry = log.find((c: { kind: string; companion: boolean }) => c.kind === 'entry' && !c.companion);
    expect(entry.title).toBe('ورود به همایش');
    await t.http.delete(`/v1/admin/event-checkins/${entry.id}`).set(admin()).expect(200);
    const regs = (await t.http.get(`/v1/admin/events/${ev}/registrations`).set(admin()).expect(200)).body;
    expect(regs[0].attendedAt).toBeNull();
    // and it may be scanned again, now that the mistake is gone
    await t.http.post(`/v1/admin/events/${ev}/checkin`).set(admin()).send({ code: myCode, kind: 'entry' }).expect(200);

    const sheet = (await t.http.get(`/v1/admin/events/${ev}/badges`).set(admin()).expect(200)).body;
    expect(sheet.people.map((p: { code: string }) => p.code).sort()).toEqual([myCode, guestCode].sort());
    expect(sheet.days).toHaveLength(1);
  });
});
