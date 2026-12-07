import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, createUnit, login, registerStudent, startApp, type TenantFixture, type TestApp } from './helpers.js';

/**
 * EVT-16 — the calls of a conference: sponsorship, a booth, a workshop proposal. Who may apply,
 * what the organiser can answer, and what happens when the answer costs money.
 */
describe('the calls of a conference', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let unit = '';
  let ev = '';
  let sponsor = '';
  let workshop = '';
  let applicant = '';
  let other = '';
  let application = '';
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
    unit = (await createUnit(t, tf, 'دانشکده مهندسی')).id;
    const start = new Date(Date.now() + 40 * 86_400_000);
    ev = (
      await t.http
        .post('/v1/admin/events')
        .set(admin())
        .send({
          title: 'همایش فراخوان‌ها',
          startsAt: start.toISOString(),
          endsAt: new Date(start.getTime() + 86_400_000).toISOString(),
          visibility: 'public',
          registrationRule: { members: true },
        })
        .expect(201)
    ).body.id;
    await t.http.post(`/v1/admin/events/${ev}/status`).set(admin()).send({ status: 'registration_open' }).expect(200);
    applicant = await student();
    other = await student();
  });

  afterAll(async () => {
    await t?.close();
  });

  it('the organiser opens a paid sponsorship call and a free workshop call', async () => {
    sponsor = (
      await t.http
        .post(`/v1/admin/events/${ev}/calls`)
        .set(admin())
        .send({
          kind: 'sponsor',
          title: 'حمایت مالی از همایش',
          description: 'بسته طلایی',
          feeAmount: 50_000_000,
          asksOrg: true,
          capacity: 1,
          form: [{ key: 'package', type: 'text', label: 'بسته پیشنهادی', required: true }],
        })
        .expect(201)
    ).body.id;
    workshop = (
      await t.http
        .post(`/v1/admin/events/${ev}/calls`)
        .set(admin())
        .send({ kind: 'workshop', title: 'پیشنهاد کارگاه', form: [{ key: 'topic', type: 'text', label: 'موضوع کارگاه', required: true }] })
        .expect(201)
    ).body.id;
    const list = (await t.http.get(`/v1/admin/events/${ev}/calls`).set(admin()).expect(200)).body;
    expect(list).toHaveLength(2);
    expect(list.every((c: { open: boolean }) => c.open)).toBe(true);
  });

  it('a visitor sees the open calls and applies to one of them', async () => {
    const calls = (await t.http.get(`/v1/events/${ev}/calls`).set(as(applicant, tf.slug)).expect(200)).body;
    expect(calls.map((c: { id: string }) => c.id).sort()).toEqual([sponsor, workshop].sort());
    const r = await t.http
      .post(`/v1/calls/${sponsor}/applications`)
      .set(as(applicant, tf.slug))
      .send({ orgName: 'شرکت نمونه', contactName: 'مریم رضایی', answers: { package: 'طلایی' } })
      .expect(201);
    application = r.body.id;
    expect(r.body.status).toBe('submitted');
    expect(r.body.code).toMatch(/^C-[0-9A-F]{8}$/u);
    // the same person applying again gets the application they already have
    const again = await t.http.post(`/v1/calls/${sponsor}/applications`).set(as(applicant, tf.slug)).send({ orgName: 'شرکت نمونه', answers: { package: 'طلایی' } }).expect(201);
    expect(again.body.id).toBe(application);
    expect(again.body.duplicate).toBe(true);
  });

  it('a call that asks for an organisation refuses an application without one', async () => {
    const r = await t.http.post(`/v1/calls/${sponsor}/applications`).set(as(other, tf.slug)).send({ answers: { package: 'نقره‌ای' } }).expect(400);
    expect(r.body.error.code).toBe('VALIDATION_FAILED');
    await t.http.post(`/v1/calls/${sponsor}/applications`).set(as(other, tf.slug)).send({ orgName: 'شرکت دوم', answers: { unknown: 'x' } }).expect(400);
  });

  it('approving a paid application turns it into a payment, and the call fills up', async () => {
    const r = await t.http.post(`/v1/admin/applications/${application}/decision`).set(admin()).send({ action: 'approve', note: 'بسته طلایی تأیید شد.' }).expect(200);
    expect(r.body.status).toBe('awaiting_payment');
    expect(r.body.amount).toBe(50_000_000);
    expect(r.body.paymentRequestId).toBeTruthy();

    const second = (
      await t.http.post(`/v1/calls/${sponsor}/applications`).set(as(other, tf.slug)).send({ orgName: 'شرکت دوم', answers: { package: 'نقره‌ای' } }).expect(201)
    ).body.id;
    const full = await t.http.post(`/v1/admin/applications/${second}/decision`).set(admin()).send({ action: 'approve' }).expect(409);
    expect(full.body.error.code).toBe('EVENT_CALL_FULL');
    await t.http.post(`/v1/admin/applications/${second}/decision`).set(admin()).send({ action: 'reject', note: 'ظرفیت تکمیل است.' }).expect(200);
  });

  it('an application sent back for a fix is answered again on the same row', async () => {
    const id = (await t.http.post(`/v1/calls/${workshop}/applications`).set(as(applicant, tf.slug)).send({ answers: { topic: 'داده‌کاوی' } }).expect(201)).body.id;
    await t.http.post(`/v1/admin/applications/${id}/decision`).set(admin()).send({ action: 'needs_fix', note: 'سرفصل‌ها را اضافه کنید.' }).expect(200);
    const fixed = await t.http.post(`/v1/calls/${workshop}/applications`).set(as(applicant, tf.slug)).send({ answers: { topic: 'داده‌کاوی کاربردی' } }).expect(201);
    expect(fixed.body.id).toBe(id);
    expect(fixed.body.status).toBe('submitted');
    const free = await t.http.post(`/v1/admin/applications/${id}/decision`).set(admin()).send({ action: 'approve' }).expect(200);
    expect(free.body.status).toBe('approved');
    expect(free.body.paymentRequestId).toBeNull();
  });

  it('only the organiser reads the applications; everyone reads their own', async () => {
    await t.http.get(`/v1/admin/events/${ev}/applications`).set(as(applicant, tf.slug)).expect(403);
    const mine = (await t.http.get('/v1/me/applications').set(as(applicant, tf.slug)).expect(200)).body;
    expect(mine).toHaveLength(2);
    expect(mine.map((m: { status: string }) => m.status).sort()).toEqual(['approved', 'awaiting_payment']);
    const all = (await t.http.get(`/v1/admin/events/${ev}/applications`).set(admin()).expect(200)).body;
    expect(all).toHaveLength(3);
    expect(all[0].callTitle).toBeTruthy();
  });

  it('a closed call takes no more applications, and a call with applications is not deleted', async () => {
    await t.http
      .patch(`/v1/admin/events/${ev}/calls/${workshop}`)
      .set(admin())
      .send({ kind: 'workshop', title: 'پیشنهاد کارگاه', active: false, form: [{ key: 'topic', type: 'text', label: 'موضوع کارگاه', required: true }] })
      .expect(200);
    const closed = await t.http.post(`/v1/calls/${workshop}/applications`).set(as(other, tf.slug)).send({ answers: { topic: 'دیر رسیدم' } }).expect(409);
    expect(closed.body.error.code).toBe('EVENT_CALL_CLOSED');
    const used = await t.http.delete(`/v1/admin/events/${ev}/calls/${workshop}`).set(admin()).expect(409);
    expect(used.body.error.code).toBe('EVENT_CALL_IN_USE');
    const calls = (await t.http.get(`/v1/events/${ev}/calls`).set(as(other, tf.slug)).expect(200)).body;
    expect(calls.map((c: { id: string }) => c.id)).toEqual([sponsor]);
  });
});
