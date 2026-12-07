/* eslint-disable no-console */
// Demo data for local development: a whole university («دانشگاه نمونه», slug `demo`) built through the
// real API in-process, so every row passes the same validation and side effects as a real request.
// Run: pnpm --filter @uni/api db:seed:demo   (accounts are listed in docs/guides/demo-data.md)
// Refuses to run in production and when the `demo` tenant already exists (rebuild: db:seed:demo:reset).

Object.assign(process.env, {
  // OTP codes are read from memory instead of being sent; background workers stay quiet while seeding
  SMS_PROVIDER: 'memory',
  OUTBOX_POLLING: 'off',
  NOTIFY_WORKER: 'off',
  SLA_SWEEP: 'off',
  MAINTENANCE: 'off',
  OTP_IP_LIMIT_PER_HOUR: '100000',
  LOGIN_IP_LIMIT_PER_15MIN: '100000',
  LOG_LEVEL: 'warn',
});

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const SLUG = process.env.DEMO_SLUG ?? 'demo';
const PASSWORD = 'Demo#1234';
const DAY = 86_400_000;

/** Stable demo mobiles: 0912 555 0NNN */
const mobile = (n: number) => `0912555${String(n).padStart(4, '0')}`;
const e164 = (m: string) => `+98${m.slice(1)}`;
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082',
  'hex',
);
const tehranDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(d);
const at = (day: string, hm: string) => new Date(`${day}T${hm}:00+03:30`).toISOString();

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('demo data is for development only');
  const { createApp } = await import('../bootstrap.js');
  const { MemorySmsProvider } = await import('../infra/sms.js');
  const { OutboxService } = await import('../modules/outbox/outbox.service.js');
  const { NotificationsService } = await import('../modules/notifications/notifications.service.js');

  const app = await createApp();
  await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${((app.getHttpServer() as Server).address() as AddressInfo).port}`;
  const sms = app.get(MemorySmsProvider);

  type Opts = { token?: string; tenant?: string; body?: unknown; headers?: Record<string, string> };
  async function call<T = any>(method: string, path: string, o: Opts = {}): Promise<T> {
    const headers: Record<string, string> = { ...(o.headers ?? {}) };
    if (o.token) headers.authorization = `Bearer ${o.token}`;
    if (o.tenant) headers['x-tenant'] = o.tenant;
    let body: FormData | string | undefined;
    if (o.body instanceof FormData) body = o.body;
    else if (o.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(o.body);
    }
    const r = await fetch(base + path, { method, headers, body, redirect: 'manual' });
    const text = await r.text();
    if (r.status >= 400) throw new Error(`${method} ${path} → ${r.status} ${text.slice(0, 400)}`);
    try {
      return (text ? JSON.parse(text) : null) as T;
    } catch {
      return text as T;
    }
  }
  const post = <T = any>(path: string, o: Opts = {}) => call<T>('POST', path, o);
  const get = <T = any>(path: string, o: Opts = {}) => call<T>('GET', path, o);
  const patch = <T = any>(path: string, o: Opts = {}) => call<T>('PATCH', path, o);
  const otp = (m: string) => {
    const code = sms.lastTo(e164(m))?.text.match(/\d{6}/)?.[0];
    if (!code) throw new Error(`no OTP for ${m}`);
    return code;
  };
  const login = async (m: string, password = PASSWORD) => (await post('/v1/auth/login', { body: { identifier: m, password } })).accessToken as string;
  const setPassword = async (m: string) => {
    await post('/v1/auth/otp/request', { body: { mobile: m, purpose: 'reset_password' } });
    const { proof } = await post('/v1/auth/otp/verify', { body: { mobile: m, purpose: 'reset_password', code: otp(m) } });
    await post('/v1/auth/password/reset', { body: { proof, newPassword: PASSWORD } });
  };
  const upload = async (token: string, purpose: string, buf: Buffer, name: string, type: string) => {
    const fd = new FormData();
    fd.set('purpose', purpose);
    fd.set('file', new Blob([new Uint8Array(buf)], { type }), name);
    return (await post('/v1/files', { token, tenant: SLUG, body: fd })).id as string;
  };
  const pdf = async (title: string) => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage();
    page.drawText(title, { x: 50, y: 760, size: 16, font });
    page.drawText('Demo manuscript generated for local development.', { x: 50, y: 730, size: 11, font });
    return Buffer.from(await doc.save());
  };
  const step = (label: string) => console.log(`• ${label}`);

  // ── platform & tenant ────────────────────────────────────────────────────
  const platformMobile = process.env.SEED_PLATFORM_ADMIN_MOBILE;
  const platformPassword = process.env.SEED_PLATFORM_ADMIN_PASSWORD;
  if (!platformMobile || !platformPassword) throw new Error('SEED_PLATFORM_ADMIN_MOBILE / _PASSWORD are required (run db:seed first)');
  const platform = await login(platformMobile, platformPassword);
  const P = { token: platform };

  step(`tenant «${SLUG}»`);
  let tenant: { id: string };
  try {
    tenant = await post('/v1/platform/tenants', { ...P, body: { slug: SLUG, nameFa: 'دانشگاه نمونه' } });
  } catch (e) {
    if (String(e).includes('409')) {
      console.log(`tenant «${SLUG}» already exists — nothing to do. Use DEMO_SLUG=other to seed another one.`);
      await app.close();
      return;
    }
    throw e;
  }
  const adminMobile = mobile(1);
  await post(`/v1/platform/tenants/${tenant.id}/admins`, { ...P, body: { mobile: adminMobile, fullName: 'دکتر مهدی سعیدی' } });
  await post(`/v1/platform/tenants/${tenant.id}/status`, { ...P, body: { status: 'active', reason: 'داده نمونه' } });
  await setPassword(adminMobile);
  const adminToken = await login(adminMobile);
  const A = { token: adminToken, tenant: SLUG };

  // ── units ────────────────────────────────────────────────────────────────
  step('units');
  const types: { id: string; key: string }[] = await get('/v1/admin/unit-types', A);
  const type = (k: string) => types.find((x) => x.key === k)!.id;
  const unit = async (nameFa: string, typeKey: string, parentId?: string) =>
    (await post('/v1/admin/units', { ...A, body: { nameFa, typeId: type(typeKey), ...(parentId ? { parentId } : {}) } })).id as string;
  const eng = await unit('دانشکده مهندسی', 'faculty');
  const sci = await unit('دانشکده علوم پایه', 'faculty');
  const hum = await unit('دانشکده علوم انسانی', 'faculty');
  const cs = await unit('گروه مهندسی کامپیوتر', 'department', eng);
  const ee = await unit('گروه مهندسی برق', 'department', eng);
  const math = await unit('گروه ریاضی', 'department', sci);

  // ── staff & faculty ──────────────────────────────────────────────────────
  step('staff and faculty');
  const roles: { id: string; key: string }[] = await get('/v1/admin/roles', A);
  const role = (k: string) => roles.find((r) => r.key === k)!.id;
  type Person = { mobile: string; token: string; membershipId: string; userId: string; fullName: string };
  async function staff(n: number, fullName: string, unitId: string, grants: { role: string; scopeType: string; scopeId?: string }[]): Promise<Person> {
    const m = mobile(n);
    const inv = await post('/v1/admin/memberships/invite', { ...A, body: { kind: 'staff', fullName, mobile: m, unitId } });
    for (const g of grants) await post('/v1/admin/role-assignments', { ...A, body: { membershipId: inv.membershipId, roleId: role(g.role), scopeType: g.scopeType, scopeId: g.scopeId } });
    await setPassword(m);
    const token = await login(m);
    const me = await get('/v1/me', { token });
    return { mobile: m, token, membershipId: inv.membershipId, userId: me.id, fullName };
  }
  const expert = await staff(10, 'زهرا کریمی', eng, [{ role: 'expert', scopeType: 'tenant' }]);
  const finance = await staff(11, 'رضا محمدی', hum, [{ role: 'finance_officer', scopeType: 'tenant' }]);
  const editor = await staff(12, 'سمیه نوری', hum, [{ role: 'news_editor', scopeType: 'tenant' }]);
  const organiser = await staff(13, 'حمید جعفری', eng, [{ role: 'event_manager', scopeType: 'tenant' }]);
  const chief = await staff(14, 'دکتر فاطمه حسینی', eng, [{ role: 'review_manager', scopeType: 'tenant' }]);
  const profA = await staff(20, 'دکتر علی رضایی', cs, [{ role: 'faculty', scopeType: 'unit_tree', scopeId: eng }, { role: 'reviewer', scopeType: 'tenant' }]);
  const profB = await staff(21, 'دکتر مریم احمدی', ee, [{ role: 'faculty', scopeType: 'unit_tree', scopeId: eng }, { role: 'reviewer', scopeType: 'tenant' }]);
  const profC = await staff(22, 'دکتر حسن موسوی', math, [{ role: 'faculty', scopeType: 'unit_tree', scopeId: sci }, { role: 'reviewer', scopeType: 'tenant' }]);

  // ── students (public registration with OTP) ──────────────────────────────
  step('students');
  async function student(n: number, fullName: string, unitId: string, memberNo: string, approve = true): Promise<Person> {
    const m = mobile(n);
    await post('/v1/auth/otp/request', { tenant: SLUG, body: { mobile: m, purpose: 'register' } });
    const { proof } = await post('/v1/auth/otp/verify', { body: { mobile: m, purpose: 'register', code: otp(m) } });
    const fd = new FormData();
    fd.set('purpose', 'membership_document');
    fd.set('file', new Blob([new Uint8Array(PNG)], { type: 'image/png' }), 'student-card.png');
    const file = await post('/v1/files', { tenant: SLUG, headers: { 'x-mobile-proof': proof }, body: fd });
    const reg = await post('/v1/registrations', {
      tenant: SLUG,
      body: { mobileProof: proof, kind: 'student', unitId, memberNo, fullName, password: PASSWORD, profile: { degree: 'msc' }, documentFileIds: [file.id], acceptTerms: true },
    });
    if (approve) await post(`/v1/admin/memberships/${reg.membershipId}/approve`, { ...A, body: {} });
    return { mobile: m, token: approve ? await login(m) : '', membershipId: reg.membershipId, userId: reg.userId, fullName };
  }
  const sara = await student(30, 'سارا رحیمی', cs, '40311001');
  const amir = await student(31, 'امیر حسینی', cs, '40311002');
  const neda = await student(32, 'ندا کاظمی', ee, '40312001');
  const reza = await student(33, 'رضا قاسمی', math, '40321001');
  await student(34, 'مینا شریفی', cs, '40311003', false); // left pending for the approval queue

  // ── workflows and cases ──────────────────────────────────────────────────
  step('workflows and cases');
  async function workflow(template: string, key: string, nameFa: string, requestType: string) {
    const w = await post(`/v1/admin/workflow-templates/${template}/instantiate`, { ...A, body: { key, nameFa, requestType } });
    const v = (await get(`/v1/admin/workflows/${w.id}`, A)).versions[0].id;
    await post(`/v1/admin/workflow-versions/${v}/validate`, A);
    await post(`/v1/admin/workflow-versions/${v}/publish`, A);
  }
  await workflow('general-request', 'general-request', 'درخواست عمومی دانشجویی', 'general_request');
  await workflow('thesis-full', 'thesis', 'تصویب پروپوزال و پایان‌نامه', 'thesis');
  const S = (p: Person) => ({ token: p.token, tenant: SLUG });
  const openTask = async (caseId: string, who: Person, stepId: string) =>
    ((await get(`/v1/cases/${caseId}`, S(who))).tasks as { id: string; stepId: string; status: string }[]).find((x) => x.stepId === stepId && x.status === 'open')!.id;
  const act = async (caseId: string, who: Person, stepId: string, body: object) => post(`/v1/cases/${caseId}/tasks/${await openTask(caseId, who, stepId)}/actions`, { ...S(who), body });

  await post('/v1/cases', { ...S(amir), body: { requestType: 'general_request', title: 'گواهی اشتغال به تحصیل', data: { subject: 'گواهی اشتغال به تحصیل', details: 'برای ارائه به نظام وظیفه نیاز دارم.' } } });
  const approved = await post('/v1/cases', { ...S(neda), body: { requestType: 'general_request', title: 'درخواست ریزنمرات', data: { subject: 'ریزنمرات ترم‌های گذشته', details: 'برای اپلای نیاز به ریزنمرات انگلیسی دارم.' } } });
  await act(approved.id, expert, 'expert-review', { action: 'approve', publicNote: 'ریزنمرات تا سه روز کاری آماده می‌شود.' });
  const fixCase = await post('/v1/cases', { ...S(reza), body: { requestType: 'general_request', title: 'تغییر گروه آموزشی', data: { subject: 'تغییر گروه', details: 'درخواست انتقال' } } });
  await act(fixCase.id, expert, 'expert-review', { action: 'return_for_fix', publicNote: 'لطفاً دلیل انتقال و گروه مقصد را دقیق بنویسید.' });

  const proposal = await upload(sara.token, 'case_attachment', await pdf('Thesis proposal'), 'proposal.pdf', 'application/pdf');
  const thesis = await post('/v1/cases', {
    ...S(sara),
    body: {
      requestType: 'thesis',
      title: 'بهینه‌سازی شبکه‌های عصبی کم‌مصرف روی لبه',
      data: { title: 'بهینه‌سازی شبکه‌های عصبی کم‌مصرف روی لبه', degree: 'msc', field: 'هوش مصنوعی', researchType: 'applied', abstract: 'هدف این پژوهش کاهش مصرف انرژی مدل‌های یادگیری عمیق روی دستگاه‌های لبه است.', advisorId: profA.membershipId, proposal },
    },
  });
  await act(thesis.id, expert, 'expert-check', { action: 'approve' });
  await act(thesis.id, profA, 'advisor', { action: 'approve' });
  await act(thesis.id, expert, 'final-approval', { action: 'approve' });
  const proposal2 = await upload(amir.token, 'case_attachment', await pdf('Thesis proposal 2'), 'proposal.pdf', 'application/pdf');
  await post('/v1/cases', {
    ...S(amir),
    body: {
      requestType: 'thesis',
      title: 'تشخیص ناهنجاری در ترافیک شبکه',
      data: { title: 'تشخیص ناهنجاری در ترافیک شبکه با یادگیری بدون ناظر', degree: 'msc', field: 'شبکه', researchType: 'applied', abstract: 'شناسایی حملات ناشناخته در شبکه‌های سازمانی.', advisorId: profB.membershipId, proposal: proposal2 },
    },
  });

  // ── fees ─────────────────────────────────────────────────────────────────
  step('fees');
  for (const f of [
    { serviceKey: 'thesis.defense', title: 'هزینه جلسه دفاع', amount: 5_000_000 },
    { serviceKey: 'certificate.transcript', title: 'صدور ریزنمرات انگلیسی', amount: 800_000 },
  ])
    await post('/v1/admin/fees', { ...S(finance), body: f });

  // ── news ─────────────────────────────────────────────────────────────────
  step('news');
  const channel = await post('/v1/admin/news-channels', { ...A, body: { nameFa: 'اخبار دانشگاه', policy: 'single' } });
  await post(`/v1/admin/news-channels/${channel.id}/members`, { ...A, body: { membershipId: editor.membershipId, role: 'author' } });
  await post(`/v1/admin/news-channels/${channel.id}/members`, { ...A, body: { membershipId: expert.membershipId, role: 'approver' } });
  const news = [
    { title: 'آغاز ثبت‌نام همایش ملی هوش مصنوعی و داده', summary: 'ثبت‌نام و ارسال مقاله برای همایش ملی آغاز شد.', bodyHtml: '<p>دانشگاه نمونه با همکاری انجمن‌های علمی، همایش ملی هوش مصنوعی و داده را برگزار می‌کند. علاقه‌مندان می‌توانند از امروز ثبت‌نام کنند و مقاله بفرستند.</p>' },
    { title: 'برگزاری کارگاه آموزشی نگارش مقاله علمی', summary: 'کارگاه دو روزه نگارش مقاله ویژه دانشجویان تحصیلات تکمیلی.', bodyHtml: '<p>این کارگاه با حضور اعضای هیئت علمی دانشکده مهندسی برگزار می‌شود.</p>' },
    { title: 'افتتاح آزمایشگاه رایانش ابری', summary: 'آزمایشگاه جدید رایانش ابری در دانشکده مهندسی افتتاح شد.', bodyHtml: '<p>این آزمایشگاه با ۴۰ سرور در اختیار پژوهشگران قرار می‌گیرد.</p>' },
  ];
  for (const n of news) {
    const p = await post('/v1/admin/news', { ...S(editor), body: { channelId: channel.id, ...n, audience: { public: true } } });
    await post(`/v1/admin/news/${p.id}/submit`, S(editor));
    await post(`/v1/admin/news/${p.id}/approve`, { ...S(expert), body: {} });
    await post(`/v1/admin/news/${p.id}/publish`, { ...S(editor), body: {} });
  }
  await post('/v1/admin/news', { ...S(editor), body: { channelId: channel.id, title: 'پیش‌نویس: تقویم آموزشی نیمسال دوم', audience: { members: true } } });

  // ── paper tracks ─────────────────────────────────────────────────────────
  step('paper tracks');
  const journal = await post('/v1/admin/paper-tracks', {
    ...S(chief),
    body: { nameFa: 'مجله علمی پژوهشی دانشگاه', description: 'مقالات پژوهشی اصیل در حوزه فنی و مهندسی', reviewMode: 'single_blind', maxRounds: 3, reviewerDays: 14, minReviewers: 1 },
  });
  const confTrack = await post('/v1/admin/paper-tracks', {
    ...S(chief),
    body: {
      nameFa: 'داوری همایش ملی هوش مصنوعی',
      reviewMode: 'double_blind',
      minReviewers: 1,
      fileRules: { formats: ['pdf', 'docx'], maxMb: 10, extras: [{ key: 'copyright', label: 'فرم واگذاری حق نشر', hint: 'فرم امضاشده را اسکن کنید.', formats: ['pdf', 'image'], required: true }] },
    },
  });
  const trackManager = await staff(15, 'دکتر نرگس طاهری', eng, [{ role: 'review_manager', scopeType: 'paper_track', scopeId: journal.id }]);

  // ── journal papers: one decided with revision, one waiting for screening ─
  step('papers');
  async function submitPaper(author: Person, body: object, extras?: Record<string, string>) {
    const d = await post('/v1/papers', { ...S(author), body });
    const manuscriptFileId = await upload(author.token, 'paper_manuscript', await pdf('Manuscript'), 'manuscript.pdf', 'application/pdf');
    await post(`/v1/papers/${d.id}/submit`, { ...S(author), body: { manuscriptFileId, ...(extras ? { extraFiles: extras } : {}) } });
    return d.id as string;
  }
  const p1 = await submitPaper(sara, {
    trackId: journal.id,
    title: 'کاهش مصرف انرژی شبکه‌های کانولوشنی با هرس ساختاریافته',
    abstract: 'روشی برای هرس کانال‌های کم‌اهمیت پیشنهاد می‌شود که مصرف انرژی را ۳۸٪ کاهش می‌دهد.',
    keywords: ['هرس شبکه', 'یادگیری عمیق', 'رایانش لبه'],
    degree: 'msc',
    field: 'هوش مصنوعی',
  });
  await post(`/v1/admin/papers/${p1}/screen`, { ...S(trackManager), body: { decision: 'send_to_review' } });
  await post(`/v1/admin/papers/${p1}/reviewers`, { ...S(trackManager), body: { reviewers: [{ membershipId: profC.membershipId }], acknowledgeConflicts: true } });
  const rv = ((await get('/v1/me/reviews', S(profC))) as { id: string; paperId?: string }[])[0]!;
  await post(`/v1/reviews/${rv.id}/accept`, S(profC));
  await post(`/v1/reviews/${rv.id}/submit`, {
    ...S(profC),
    body: { recommendation: 'minor_revision', commentsToAuthor: 'روش ارزیابی خوب است؛ لطفاً مقایسه با روش‌های هرس غیرساختاریافته را اضافه کنید.', confidentialComments: 'مقاله قابل قبول است.' },
  });
  await post(`/v1/admin/papers/${p1}/decision`, { ...S(trackManager), body: { decision: 'minor_revision', note: 'لطفاً نظر داور را اعمال کنید.', revisionDays: 21 } });
  await submitPaper(amir, { trackId: journal.id, title: 'مسیریابی انرژی‌آگاه در شبکه‌های حسگر بی‌سیم', abstract: 'یک الگوریتم مسیریابی با عمر شبکه بیشتر.', keywords: ['شبکه حسگر'], degree: 'msc' });

  // ── the conference ───────────────────────────────────────────────────────
  step('conference');
  const start = new Date(Date.now() + 30 * DAY);
  const d1 = tehranDay(start);
  const d2 = tehranDay(new Date(start.getTime() + DAY));
  const O = S(organiser);
  const conf = await post('/v1/admin/events', {
    ...O,
    body: {
      title: 'همایش ملی هوش مصنوعی و علم داده ۱۴۰۵',
      descriptionHtml:
        '<p>همایش ملی هوش مصنوعی و علم داده با هدف گردآوری پژوهشگران، صنعتگران و دانشجویان برگزار می‌شود. محورهای همایش شامل یادگیری عمیق، پردازش زبان طبیعی، بینایی ماشین و کاربردهای صنعتی است.</p>',
      category: 'همایش',
      organizer: 'دانشکده مهندسی',
      organizerUnitId: eng,
      startsAt: at(d1, '08:30'),
      endsAt: at(d2, '17:00'),
      location: 'تالار اصلی دانشکده مهندسی',
      visibility: 'public',
      registrationRule: { authenticated: true },
      capacity: 300,
      allowCancel: true,
      companionsEnabled: true,
      companionFee: 500_000,
      companionMax: 2,
      forumEnabled: true,
      forumWriters: 'registered',
      paperTrackId: confTrack.id,
      paperDeadline: new Date(Date.now() + 20 * DAY).toISOString(),
      paperRule: { members: true },
      paperFlow: { screening: true, finalVersion: { enabled: true, days: 7 }, fee: { enabled: false, amount: null }, presentation: true, autoRegister: true },
    },
  });
  await post(`/v1/admin/events/${conf.id}/status`, { ...O, body: { status: 'registration_open' } });
  await post(`/v1/admin/events/${conf.id}/paper-call`, { ...A, body: { approve: true, note: 'روند داوری مناسب است.' } });
  await post(`/v1/admin/events/${conf.id}/days`, { ...O, body: { days: [{ day: d1, title: 'روز اول — افتتاحیه' }, { day: d2, title: 'روز دوم — کارگاه‌ها' }] } });
  const days: { id: string; day: string }[] = await get(`/v1/admin/events/${conf.id}/days`, O);
  const day1 = days.find((x) => x.day === d1)!.id;
  const day2 = days.find((x) => x.day === d2)!.id;
  const tStudent = await post(`/v1/admin/events/${conf.id}/tickets`, { ...O, body: { title: 'دانشجو', note: 'با کارت دانشجویی معتبر', amount: 1_500_000, eligibility: { members: true }, sort: 0 } });
  const tGeneral = await post(`/v1/admin/events/${conf.id}/tickets`, { ...O, body: { title: 'عمومی', amount: 3_000_000, sort: 1 } });
  const tFree = await post(`/v1/admin/events/${conf.id}/tickets`, { ...O, body: { title: 'اعضای هیئت علمی', amount: 0, sort: 2 } });
  await post(`/v1/admin/events/${conf.id}/discounts`, { ...O, body: { code: 'EARLY1405', kind: 'percent', value: 20, maxUses: 50, ticketIds: [tStudent.id, tGeneral.id] } });
  await post(`/v1/admin/events/${conf.id}/workshops`, { ...O, body: { dayId: day2, title: 'کارگاه یادگیری عمیق با PyTorch', amount: 1_000_000, capacity: 40, certificate: true } });
  await post(`/v1/admin/events/${conf.id}/workshops`, { ...O, body: { dayId: day2, title: 'کارگاه نگارش مقاله علمی', amount: 0, capacity: 60, certificate: true } });

  const session = async (body: object, items: object[] = []) => {
    const s = await post(`/v1/admin/events/${conf.id}/sessions`, { ...O, body });
    for (const [i, it] of items.entries()) await post(`/v1/admin/sessions/${s.id}/items`, { ...O, body: { sort: i, ...it } });
  };
  await session({ dayId: day1, title: 'مراسم افتتاحیه', kind: 'ceremony', room: 'تالار اصلی', startsAt: at(d1, '08:30'), endsAt: at(d1, '09:30'), sort: 0 }, [
    { kind: 'talk', title: 'سخنرانی رئیس دانشگاه', presenter: 'دکتر مهدی سعیدی' },
  ]);
  await session({ dayId: day1, title: 'سخنرانی کلیدی', kind: 'talk', room: 'تالار اصلی', chair: 'دکتر علی رضایی', startsAt: at(d1, '09:30'), endsAt: at(d1, '10:30'), sort: 1 }, [
    { kind: 'talk', title: 'آینده مدل‌های زبانی بزرگ در صنعت', presenter: 'دکتر مریم احمدی', affiliation: 'دانشگاه نمونه' },
  ]);
  await session({ dayId: day1, title: 'پذیرایی', kind: 'break', startsAt: at(d1, '10:30'), endsAt: at(d1, '11:00'), sort: 2 });
  await session({ dayId: day1, title: 'میزگرد هوش مصنوعی و اشتغال', kind: 'panel', room: 'سالن ۲', chair: 'دکتر حسن موسوی', startsAt: at(d1, '11:00'), endsAt: at(d1, '12:30'), sort: 3 });
  await session({ dayId: day2, title: 'ارائه‌های شفاهی — بینایی ماشین', kind: 'talk', room: 'سالن ۱', startsAt: at(d2, '09:00'), endsAt: at(d2, '10:30'), sort: 0 });
  await session({ dayId: day2, title: 'نمایش پوسترها', kind: 'poster', room: 'لابی', startsAt: at(d2, '11:00'), endsAt: at(d2, '12:00'), sort: 1 });

  // calls: a paid sponsorship, booths, workshop proposals
  const sponsor = await post(`/v1/admin/events/${conf.id}/calls`, {
    ...O,
    body: { kind: 'sponsor', title: 'حمایت مالی از همایش', description: 'بسته طلایی: نشان در همه اقلام تبلیغاتی و غرفه ویژه.', feeAmount: 50_000_000, asksOrg: true, capacity: 3, form: [{ key: 'package', type: 'text', label: 'بسته پیشنهادی', required: true }] },
  });
  await post(`/v1/admin/events/${conf.id}/calls`, { ...O, body: { kind: 'booth', title: 'غرفه نمایشگاه جانبی', description: 'غرفه ۹ متری در لابی همایش.', feeAmount: 15_000_000, asksOrg: true, capacity: 12 } });
  const proposalCall = await post(`/v1/admin/events/${conf.id}/calls`, {
    ...O,
    body: { kind: 'workshop', title: 'پیشنهاد برگزاری کارگاه', form: [{ key: 'topic', type: 'text', label: 'موضوع کارگاه', required: true }, { key: 'hours', type: 'number', label: 'مدت (ساعت)' }] },
  });

  // registrations: a paid one (sandbox), a free one, a pending payment
  step('registrations and payments');
  const pay = async (who: Person, paymentId: string) => {
    const s = await post(`/v1/payments/${paymentId}/start`, S(who));
    const authority = String(s.redirectUrl).split('/').pop()!;
    await get(`/v1/payment-sandbox/${authority}/decide?outcome=success`);
    await post(`/v1/payments/${paymentId}/verify`, { tenant: SLUG, body: { authority } });
  };
  const regSara = await post(`/v1/events/${conf.id}/registrations`, { ...S(sara), body: { answers: {}, basket: { ticketId: tStudent.id, discountCode: 'EARLY1405' } } });
  if (regSara.paymentId) await pay(sara, regSara.paymentId);
  while ((await app.get(OutboxService).drain()) > 0); // the paid registration is confirmed by the outbox
  await post(`/v1/events/${conf.id}/registrations`, { ...S(profA), body: { answers: {}, basket: { ticketId: tFree.id } } });
  await post(`/v1/events/${conf.id}/registrations`, { ...S(neda), body: { answers: {}, basket: { ticketId: tStudent.id } } }); // left awaiting payment

  // call applications
  const app1 = await post(`/v1/calls/${sponsor.id}/applications`, { ...S(reza), body: { orgName: 'شرکت داده‌پردازان نوین', contactName: 'رضا قاسمی', contactPhone: '02188776655', contactEmail: 'info@example.com', answers: { package: 'طلایی' } } });
  await post(`/v1/admin/applications/${app1.id}/decision`, { ...O, body: { action: 'approve', note: 'بسته طلایی تأیید شد؛ لطفاً هزینه را پرداخت کنید.' } });
  await post(`/v1/calls/${proposalCall.id}/applications`, { ...S(profB), body: { contactName: 'دکتر مریم احمدی', answers: { topic: 'پردازش زبان فارسی با مدل‌های ترنسفورمر', hours: 4 } } });

  // forum
  const topic = await post(`/v1/events/${conf.id}/forum/topics`, { ...S(sara), body: { title: 'آیا ارائه مجازی امکان‌پذیر است؟', body: 'برای نویسندگان خارج از استان، امکان ارائه آنلاین وجود دارد؟', category: 'ارائه' } });
  await post(`/v1/forum/topics/${topic.id}/posts`, { ...O, body: { body: 'بله، برای مقالات پذیرفته‌شده ارائه آنلاین هم پیش‌بینی شده است.' } });
  await post(`/v1/events/${conf.id}/forum/topics`, { ...S(profA), body: { title: 'پیشنهاد نشست تخصصی پردازش تصویر پزشکی', body: 'اگر مقالات کافی برسد، یک نشست جداگانه پیشنهاد می‌کنم.', category: 'برنامه' } });

  // a conference paper
  const copyright = await upload(neda.token, 'paper_attachment', PNG, 'copyright.png', 'image/png');
  await submitPaper(neda, { eventId: conf.id, title: 'تشخیص خودکار عیوب سطحی با شبکه‌های عصبی سبک', abstract: 'یک مدل سبک برای خط تولید.', keywords: ['بینایی ماشین'], degree: 'msc' }, { copyright });

  // ── a webinar for members ────────────────────────────────────────────────
  step('webinar');
  const wStart = new Date(Date.now() + 7 * DAY);
  const wd = tehranDay(wStart);
  const webinar = await post('/v1/admin/events', {
    ...O,
    body: {
      title: 'وبینار آشنایی با سامانه‌های پیشنهاددهنده',
      descriptionHtml: '<p>وبینار رایگان ویژه دانشجویان و اعضای هیئت علمی.</p>',
      category: 'وبینار',
      organizerUnitId: eng,
      startsAt: at(wd, '16:00'),
      endsAt: at(wd, '18:00'),
      onlineUrl: 'https://meet.example.com/recsys',
      visibility: 'own_tenant',
      registrationRule: { members: true },
      capacity: 100,
      form: [{ key: 'level', label: 'سطح آشنایی', type: 'select', required: true, options: [{ value: 'beginner', label: 'مبتدی' }, { value: 'advanced', label: 'پیشرفته' }] }],
    },
  });
  await post(`/v1/admin/events/${webinar.id}/status`, { ...O, body: { status: 'registration_open' } });
  for (const p of [amir, reza]) await post(`/v1/events/${webinar.id}/registrations`, { ...S(p), body: { answers: { level: 'beginner' } } });

  // ── notifications ────────────────────────────────────────────────────────
  step('notifications');
  while ((await app.get(OutboxService).drain()) > 0);
  const later = new Date(Date.now() + 12 * 3_600_000);
  while ((await app.get(NotificationsService).deliver(later)) > 0);

  await app.close();
  console.log(`\nDone. Tenant «${SLUG}» is ready; every demo account uses the password ${PASSWORD}.`);
  console.log('Accounts: docs/guides/demo-data.md');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
