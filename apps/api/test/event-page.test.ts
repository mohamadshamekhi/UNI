import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createPlatformAdmin, createTenant, PNG, startApp, type TenantFixture, type TestApp } from './helpers.js';

/** Conference page: organisers place sections (banner, the event's own blocks) in three areas. */
describe('conference page layout', () => {
  let t: TestApp;
  let tf: TenantFixture;
  let other: TenantFixture;
  let ev = '';
  const admin = () => as(tf.adminToken, tf.slug);
  const image = async (fx: TenantFixture, purpose = 'news_image') =>
    (await t.http.post('/v1/files').set(as(fx.adminToken, fx.slug)).field('purpose', purpose).attach('file', PNG, 'banner.png').expect(201)).body.id as string;
  type Section = { id: string; type: string; area: string; hidden?: boolean; fileId?: string | null; subtitle?: string };
  const byType = (sections: Section[]) => Object.fromEntries(sections.map((s) => [s.type, s]));

  beforeAll(async () => {
    t = await startApp();
    const platform = await createPlatformAdmin(t);
    tf = await createTenant(t, platform.token);
    other = await createTenant(t, platform.token);
    const start = new Date(Date.now() + 20 * 86_400_000);
    ev = (
      await t.http
        .post('/v1/admin/events')
        .set(admin())
        .send({ title: 'همایش ملی صنایع غذایی', startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 86_400_000).toISOString(), visibility: 'public', registrationRule: { members: true } })
        .expect(201)
    ).body.id;
    await t.http.post(`/v1/admin/events/${ev}/status`).set(admin()).send({ status: 'registration_open' }).expect(200);
  });
  afterAll(() => t.close());

  it('an event without a page has the standard layout, every built-in block in place', async () => {
    const m = await t.http.get(`/v1/admin/events/${ev}`).set(admin()).expect(200);
    expect(m.body.page.sections.map((s: Section) => `${s.type}:${s.area}`)).toEqual(['cover:main', 'header:main', 'details:main', 'description:main', 'registration:side']);
    const pub = await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200);
    expect(pub.body.page).toEqual(m.body.page);
  });

  it('organisers place a banner and move or hide the built-in blocks; missing ones come back', async () => {
    const banner = await image(tf);
    const page = {
      sections: [
        { id: 'b1', type: 'banner', area: 'top', fileId: banner, subtitle: 'بیست‌ویکمین همایش ملی', size: 'tall' },
        { id: 'registration', type: 'registration', area: 'side' },
        { id: 'header', type: 'header', area: 'side' },
        { id: 'description', type: 'description', area: 'main', hidden: true },
        { id: 'description-2', type: 'description', area: 'top' }, // a second copy of a built-in is dropped
      ],
    };
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page }).expect(200);
    const sections = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections as Section[];
    expect(sections.map((s) => s.id)).toEqual(['b1', 'registration', 'header', 'description', 'cover', 'details']);
    expect(byType(sections).banner).toMatchObject({ area: 'top', fileId: banner, subtitle: 'بیست‌ویکمین همایش ملی', size: 'tall' });
    expect(byType(sections).header!.area).toBe('side');
    expect(byType(sections).description!.hidden).toBe(true);
    expect(byType(sections).cover!.area).toBe('main'); // not placed → default place

    // the banner is served publicly; another file of the university is not
    await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${banner}`).expect(200);
    const unrelated = await image(tf);
    await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${unrelated}`).expect(404);

    // clearing the page goes back to the standard layout
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
    const back = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections as Section[];
    expect(back.map((s) => s.type)).toEqual(['cover', 'header', 'details', 'description', 'registration']);
  });

  it('a key dates table keeps its rows in order; bad dates and empty labels are refused', async () => {
    const rows = [
      { label: 'مهلت ارسال مقاله', date: '2026-12-20', note: 'تمدید شد' },
      { label: 'اعلام نتایج داوری', date: '2027-01-05' },
      { label: 'برگزاری همایش', date: '2027-01-20' },
    ];
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'd1', type: 'dates', area: 'side', title: 'تاریخ‌های مهم', rows }] } }).expect(200);
    const sections = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections as (Section & { rows?: unknown[]; title?: string })[];
    expect(sections[0]).toMatchObject({ type: 'dates', area: 'side', title: 'تاریخ‌های مهم', rows });
    const bad = (row: Record<string, string>) => t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'd1', type: 'dates', area: 'main', rows: [row] }] } });
    await bad({ label: 'اعلام نتایج', date: '1405/10/15' }).expect(400);
    await bad({ label: '   ', date: '2027-01-05' }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });

  it('speakers show with their photos; a photo from elsewhere or a missing name is refused', async () => {
    const photo = await image(tf);
    const items = [
      { name: 'دکتر سارا رضایی', role: 'دبیر علمی همایش', fileId: photo, link: 'https://example.com/rezaei' },
      { name: 'دکتر علی محمدی', role: 'سخنران کلیدی', fileId: null },
    ];
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'p1', type: 'people', area: 'main', title: 'سخنرانان', items }] } }).expect(200);
    const sections = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections as (Section & { items?: unknown[] })[];
    expect(sections[0]).toMatchObject({ type: 'people', title: 'سخنرانان', items });
    await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${photo}`).expect(200);
    const bad = (item: Record<string, unknown>) => t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'p1', type: 'people', area: 'main', items: [item] }] } });
    await bad({ name: '  ', fileId: null }).expect(400);
    await bad({ name: 'بدون لینک درست', fileId: null, link: 'not a url' }).expect(400);
    await bad({ name: 'عکس دانشگاه دیگر', fileId: await image(other) }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
    await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${photo}`).expect(404);
  });

  it('sponsor logos show with their names and links; an unnamed sponsor is refused', async () => {
    const logo = await image(tf);
    const items = [
      { name: 'پایگاه استنادی علوم جهان اسلام (ISC)', fileId: logo, link: 'https://isc.ac' },
      { name: 'انجمن علوم و صنایع غذایی', fileId: null },
    ];
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'sp', type: 'sponsors', area: 'main', title: 'حامیان و نمایه‌ها', items }] } }).expect(200);
    const sections = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections as (Section & { items?: unknown[] })[];
    expect(sections[0]).toMatchObject({ type: 'sponsors', items });
    await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${logo}`).expect(200);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'sp', type: 'sponsors', area: 'main', items: [{ name: '', fileId: logo }] }] } }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });

  it('a slider keeps its slides in order and serves their pictures publicly; a slide without a picture is refused', async () => {
    const one = await image(tf);
    const two = await image(tf);
    const items = [
      { fileId: one, caption: 'افتتاحیه', body: 'سالن اصلی', link: 'https://example.org/gallery' },
      { fileId: two },
    ];
    await t.http
      .patch(`/v1/admin/events/${ev}`)
      .set(admin())
      .send({ page: { sections: [{ id: 'sl', type: 'slider', area: 'main', title: 'گالری تصاویر', items, fit: 'cover', ratio: '16-9', autoplay: 6 }] } })
      .expect(200);
    const sections = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections as Section[];
    expect(sections[0]).toMatchObject({ type: 'slider', items, fit: 'cover', ratio: '16-9', autoplay: 6 });
    // both slides are on the page, so both pictures are public
    await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${one}`).expect(200);
    await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${two}`).expect(200);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'sl', type: 'slider', area: 'main', items: [{ caption: 'بدون تصویر' }] }] } }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'sl', type: 'slider', area: 'main', items: [{ fileId: one }], autoplay: 99 }] } }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });

  it('downloads are served with their name as attachments, with type and size on the page', async () => {
    const file = await image(tf, 'news_attachment');
    const items = [{ name: 'قالب نگارش مقاله', fileId: file, note: 'نسخه ۱۴۰۵' }];
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'dl', type: 'downloads', area: 'side', title: 'فایل‌ها', items }] } }).expect(200);
    const body = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body;
    expect(body.page.sections[0]).toMatchObject({ type: 'downloads', items });
    expect(body.pageFiles[file]).toMatchObject({ mimeType: 'image/png', sizeBytes: PNG.length });
    const res = await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${file}?download=1`).expect(200);
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="banner\.png"; filename\*=UTF-8''banner\.png$/);
    const inline = await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${file}`).expect(200);
    expect(inline.headers['content-disposition']).toMatch(/^inline;/);
    // a download needs a file and a name
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'dl', type: 'downloads', area: 'side', items: [{ name: 'بدون فایل' }] }] } }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });

  it('announcements keep their posters public and need a title and a day', async () => {
    const poster = await image(tf);
    const items = [
      { title: 'تمدید مهلت ارسال مقاله', date: '2026-12-01', body: 'مهلت ارسال تا ۱۴ آذر تمدید شد.\nبرای ارسال وارد سامانه شوید.', fileId: poster },
      { title: 'آغاز ثبت‌نام', date: '2026-11-20', fileId: null },
    ];
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'an', type: 'announcements', area: 'main', items }] } }).expect(200);
    const sections = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections as (Section & { items?: unknown[] })[];
    expect(sections[0]).toMatchObject({ type: 'announcements', items });
    await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${poster}`).expect(200);
    const bad = (item: Record<string, unknown>) => t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'an', type: 'announcements', area: 'main', items: [item] }] } });
    await bad({ title: '', date: '2026-12-01', fileId: null }).expect(400);
    await bad({ title: 'بدون تاریخ', fileId: null }).expect(400);
    await bad({ title: 'متن بلند', date: '2026-12-01', body: 'ا'.repeat(2001), fileId: null }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });

  it('free text keeps its formatting but loses scripts and handlers', async () => {
    const html = '<h2>محورهای همایش</h2><ul><li>ایمنی مواد غذایی</li></ul><p onclick="alert(1)">متن <strong>مهم</strong></p><script>alert(1)</script>';
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ id: 'tx', type: 'text', area: 'main', title: 'فراخوان', html }] } }).expect(200);
    const s = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections[0];
    expect(s).toMatchObject({ type: 'text', title: 'فراخوان' });
    expect(s.html).toContain('<li>ایمنی مواد غذایی</li>');
    expect(s.html).toContain('<strong>مهم</strong>');
    expect(s.html).not.toMatch(/script|onclick/);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });

  it('rows: old pages convert from their areas; rows keep every section once and the hero alone', async () => {
    type Row = { id: string; layout: string; columns: string[][]; background?: string };
    // standard page → hero row, then main + side as two-thirds / one-third
    const std = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.rows as Row[];
    expect(std).toEqual([
      { id: 'r-hero', layout: '1', columns: [['header']] },
      { id: 'r-main', layout: '2-1', columns: [['cover', 'details', 'description'], ['registration']] },
    ]);
    const rows = [
      { id: 'a', layout: '1-1', background: 'soft', columns: [['details', 'header'], ['registration', 'ghost'], ['description']] }, // 3rd column folds into the 2nd
      { id: 'a', layout: '1', columns: [['cover']] }, // duplicate row id dropped
      { id: 'b', layout: '1-1-1', columns: [['details']] }, // already placed → removed here; columns padded
    ];
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [], rows } }).expect(200);
    const got = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.rows as Row[];
    expect(got).toEqual([
      { id: 'a-hero', layout: '1', columns: [['header']] },
      { id: 'a', layout: '1-1', background: 'soft', columns: [['details'], ['registration', 'description']] },
      { id: 'b', layout: '1-1-1', columns: [[], [], []] },
      { id: 'r-rest', layout: '1', columns: [['cover']] },
    ]);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [], rows: [{ id: 'x', layout: '4', columns: [] }] } }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });

  it('refuses malformed pages and images that are not this university’s public uploads', async () => {
    const bad = (sections: unknown[]) => t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections } });
    expect((await bad([{ id: 'x', type: 'banner', area: 'left', fileId: null }]).expect(400)).body.error.details.field).toBe('page');
    await bad([{ id: 'x', type: 'video', area: 'top' }]).expect(400);
    await bad([{ id: 'x', type: 'details', area: 'top', fileId: null }]).expect(400); // only the hero carries a picture
    const foreign = await image(other);
    await bad([{ id: 'x', type: 'banner', area: 'top', fileId: foreign }]).expect(400);
    const confidential = await image(tf, 'case_attachment');
    await bad([{ id: 'x', type: 'banner', area: 'top', fileId: confidential }]).expect(400);
  });

  it('sections take a style and the hero its own words, picture and countdown switch', async () => {
    const pic = await image(tf);
    const header = { id: 'header', type: 'header', title: 'همایش ملی', subtitle: 'دهمین دوره', primaryLabel: 'همین حالا ثبت‌نام کنید', secondaryLabel: 'ارسال مقاله', countdown: false, fileId: pic };
    const people = { id: 'p1', type: 'people', items: [], eyebrow: 'چهره‌ها', intro: 'سخنرانان کلیدی همایش', align: 'center', variant: 'plain' };
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [header, people] } }).expect(200);
    const sections = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections as Section[];
    expect(sections[0]).toMatchObject(header);
    expect(sections[1]).toMatchObject(people);
    await t.http.get(`/v1/tenants/${tf.slug}/events/${ev}/files/${pic}`).expect(200);
    const bad = (sec: Record<string, unknown>) => t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [sec] } });
    await bad({ id: 'c', type: 'cover', primaryLabel: 'فقط برای سربرگ' }).expect(400);
    await bad({ ...people, align: 'end' }).expect(400);
    await bad({ ...header, primaryLabel: '   ' }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });

  it('stats show big numbers and a call to action points to registration, the call or a web address', async () => {
    const stats = { id: 'st', type: 'stats', title: 'همایش در یک نگاه', items: [{ value: '۱۲۰+', label: 'مقاله' }, { value: '۴۰', label: 'سخنران', note: 'از ۱۲ دانشگاه' }] };
    const cta = { id: 'go', type: 'cta', title: 'جای خود را رزرو کنید', body: 'ظرفیت محدود است.', buttonLabel: 'ثبت‌نام', target: 'register' };
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [stats, cta] } }).expect(200);
    const sections = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page.sections as Section[];
    expect(sections.slice(0, 2)).toMatchObject([stats, cta]);
    const bad = (sec: Record<string, unknown>) => t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [sec] } });
    await bad({ ...stats, items: [{ value: '', label: 'مقاله' }] }).expect(400);
    await bad({ ...cta, target: 'link' }).expect(400);
    await bad({ ...cta, title: '  ' }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [{ ...cta, target: 'link', link: 'https://example.com/program.pdf' }] } }).expect(200);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });

  it('a classic three-column page: side menu links, clickable poster banners, compact committee, news feed', async () => {
    const poster = await image(tf);
    const sections = [
      { id: 'menu', type: 'links', title: 'دسترسی سریع', items: [{ label: 'راهنمای نویسندگان', url: 'https://example.com/guide' }] },
      { id: 'ad', type: 'banner', fileId: poster, size: 'auto', link: 'https://example.com/call' },
      { id: 'team', type: 'people', items: [{ name: 'دکتر سارا رضایی', fileId: null }], style: 'compact' },
      { id: 'news', type: 'announcements', items: [{ title: 'تمدید مهلت', date: '2026-12-01', fileId: poster }], style: 'feed' },
    ];
    const rows = [{ id: 'r', layout: '1-2-1', columns: [['menu'], ['news'], ['ad', 'team']] }];
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections, rows } }).expect(200);
    const page = (await t.http.get(`/v1/events/${ev}`).set({ 'x-tenant': tf.slug }).expect(200)).body.page as { sections: Section[]; rows: unknown[] };
    expect(page.sections.slice(0, 4)).toMatchObject(sections);
    expect(page.rows[0]).toMatchObject(rows[0]!);
    const bad = (sec: Record<string, unknown>) => t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: { sections: [sec] } });
    await bad({ id: 'menu', type: 'links', items: [{ label: 'بدون نشانی', url: 'not a url' }] }).expect(400);
    await bad({ id: 'team', type: 'people', items: [], style: 'grid' }).expect(400);
    await t.http.patch(`/v1/admin/events/${ev}`).set(admin()).send({ page: null }).expect(200);
  });
});
