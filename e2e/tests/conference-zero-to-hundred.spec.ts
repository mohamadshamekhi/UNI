import { expect, request, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { HUMAN, JOURNEY_TIMEOUT, pause, say, signIn, type } from "./human";
import { ADMIN, API, apiLogin, approvedStudent, asTenant, BACKOFFICE, facultyMember, ok, TENANT, WEB } from "./support";

/**
 * A conference from zero to hundred — the hardest path the system supports, narrated step by step
 * for demos and training. Everything a person does goes through the UI:
 *
 *  setup     review track (double-blind, 2 reviewers, 3 rounds) · conference with a paper call whose
 *            flow is screening → review → presentation type → final version → paper fee → automatic
 *            registration · two conference days · ticket groups · workshops · meals and lodging ·
 *            companions · a discount code · the opening session · call approval · opening registration
 *  papers    submission with abstract, keywords and a co-author · screening sends it back for a fix ·
 *            resubmission · a member and a guest reviewer · round 1 asks for major revision ·
 *            the author revises with a response letter · round 2 · accepted for an oral talk ·
 *            final version · paper fee through the bank · the author is registered automatically
 *  attendees a member registers with a ticket, a workshop, lunches, lodging and a companion, uses the
 *            discount code and pays · the entry badge
 *  the day   the accepted paper goes into the programme · check-in at the door · lunch and workshop
 *            handed out · certificates issued and seen by the attendee
 *
 * Needs a university with at least one unit (run zero-to-hundred.spec.ts first on an empty system).
 * Author, reviewer and attendee accounts are prepared through the API; the rest is UI.
 *
 * Watch it:  E2E_HUMAN=1 E2E_PACE=1.3 pnpm test:e2e --headed tests/conference-zero-to-hundred.spec.ts
 */
test.describe.configure({ mode: "serial", timeout: JOURNEY_TIMEOUT });

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!);

test.describe("conference zero to hundred", () => {
  // the narrated run reads naturally; repeated fast runs need distinct names
  const tag = HUMAN ? "" : ` ${String(Date.now()).slice(-5)}`;
  const trackName = `داوری مقالات همایش${tag}`;
  const eventTitle = `همایش ملی هوش مصنوعی و علم داده${tag}`;
  const paperTitle = `خوشه‌بندی برخط داده‌های جریانی با یادگیری عمیق${tag}`;
  const days = [
    { n: 1, date: 10, title: "روز اول: افتتاحیه و ارائه‌ها" },
    { n: 2, date: 11, title: "روز دوم: کارگاه‌ها و اختتامیه" },
  ];
  const tickets = [
    { title: "دانشجویان", amount: "1500000", who: "members", note: "ویژه دانشجویان دانشگاه" },
    { title: "اعضای هیئت علمی و پژوهشگران", amount: "3000000", who: "authenticated", note: "برای همه دارندگان حساب" },
  ];
  const workshops = [
    { title: "یادگیری عمیق با PyTorch", day: 0, presenter: "دکتر حمید صادقی", room: "سایت کامپیوتر ۱", capacity: "30", amount: "800000", companions: false },
    { title: "نگارش و داوری مقاله علمی", day: 1, presenter: "دکتر نرگس امینی", room: "سالن ۲", capacity: "60", amount: "0", companions: true },
  ];
  const addons = [
    { kind: "meal", day: 0, title: "ناهار روز اول", amount: "350000", max: "3" },
    { kind: "meal", day: 1, title: "ناهار روز دوم", amount: "350000", max: "3" },
    { kind: "accommodation", day: -1, title: "اسکان در مهمانسرای دانشگاه (هر شب)", amount: "1200000", max: "2" },
  ];
  const discount = { code: "EARLY20", percent: "20" };
  const author = { name: `مریم احمدی${tag}`, mobile: "", password: "Author#E2e2026" };
  const reviewer = { name: `دکتر علی نوری${tag}`, mobile: "", password: "Reviewer#E2e2026" };
  const attendee = { name: `رضا موسوی${tag}`, mobile: "", password: "Attendee#E2e2026" };
  const companion = { name: "نیلوفر موسوی", relation: "همسر" };
  const guests = ["دکتر سارا کیانی", "دکتر کاوه رستمی"];
  let api: APIRequestContext;
  let eventId = "";
  let paperId = "";
  let badgeCode = "";

  const panelEvent = () => `${BACKOFFICE}/t/${TENANT}/events/${eventId}`;
  const portalEvent = () => `${WEB}/${TENANT}/events/${eventId}`;
  const pdf = async (text: string) => {
    const doc = await PDFDocument.create();
    doc.addPage().drawText(text);
    return Buffer.from(await doc.save());
  };
  /** the portal and panel offer a guided tour on first visit; a presenter declines it */
  const noTour = async (page: Page) => {
    const no = page.getByRole("button", { name: "نه، ممنون" });
    if (await no.isVisible().catch(() => false)) await no.click();
  };
  const selectByText = async (select: Locator, text: string) => {
    await select.selectOption((await select.locator("option", { hasText: text }).first().getAttribute("value"))!);
  };
  /** opens a Jalali date picker, moves to next month and picks a day */
  const pickNextMonthDay = async (page: Page, trigger: Locator, day: number) => {
    await trigger.click();
    const cal = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "ماه بعد" }) });
    await cal.getByRole("button", { name: "ماه بعد" }).click();
    await cal.getByRole("gridcell", { name: new RegExp(`^${fa(day)} `) }).click();
  };
  const tab = (page: Page, name: string | RegExp) => page.getByRole("tab", typeof name === "string" ? { name, exact: true } : { name }).click();
  /** sandbox bank: pay, follow the bank's redirect back to this portal, open the receipt */
  const payInSandbox = async (page: Page) => {
    await page.waitForURL(/\/payments\/[0-9a-f-]{36}$/);
    await say(page, "صورت‌حساب", "پیش از رفتن به بانک، مبلغ و شرح پرداخت نمایش داده می‌شود؛ پرداخت فقط از درگاه بانکی انجام می‌شود.");
    await page.getByRole("button", { name: "پرداخت آنلاین" }).click();
    await page.waitForURL(/payment-sandbox\/SBX/);
    await say(page, "درگاه بانک (محیط آزمایشی)", "در محیط واقعی این صفحه‌ی بانک است. اینجا «پرداخت موفق» را می‌زنیم تا بانک کاربر را با نتیجه به سامانه برگرداند.");
    const [res] = await Promise.all([page.waitForResponse((r) => r.url().includes("/decide?outcome=success")), page.getByRole("link", { name: "پرداخت موفق" }).click()]);
    await page.goto((await res.allHeaders())["location"]!.replace(/^https?:\/\/[^/]+/, WEB));
    await expect(page.getByText("پرداخت با موفقیت انجام شد")).toBeVisible();
    await say(page, "پرداخت تأیید شد", "سامانه پاسخ بانک را جداگانه از خود بانک استعلام می‌کند و فقط پس از تأیید، رسید صادر می‌شود.");
    await page.getByRole("link", { name: "مشاهده رسید" }).click();
    await expect(page.getByRole("heading", { name: "رسید پرداخت" })).toBeVisible();
    await pause(page);
  };

  test.beforeAll(async () => {
    api = await request.newContext();
    const probe = await api.get(`${API}/v1/public/units`, { headers: { "x-tenant": TENANT } });
    if (!probe.ok() || !(await probe.json()).length)
      throw new Error(`University «${TENANT}» does not exist or has no units: run tests/zero-to-hundred.spec.ts with the same E2E_TENANT first.`);
    const adminToken = await apiLogin(api, ADMIN.mobile, ADMIN.password);
    Object.assign(author, await approvedStudent(api, adminToken, author.password, author.name));
    Object.assign(attendee, await approvedStudent(api, adminToken, attendee.password, attendee.name));
    const r = await facultyMember(api, adminToken, reviewer.password, reviewer.name);
    reviewer.mobile = r.mobile;
    const roles = await ok<{ id: string; key: string }[]>(api.get(`${API}/v1/admin/roles`, { headers: asTenant(adminToken) }));
    await ok(api.post(`${API}/v1/admin/role-assignments`, { headers: asTenant(adminToken), data: { membershipId: r.membershipId, roleId: roles.find((x) => x.key === "reviewer")!.id, scopeType: "tenant" } }));
  });
  test.afterAll(() => api.dispose());

  // ───────────────────────────── setup ─────────────────────────────

  test("۱. روند داوری: دوسوکور، دست‌کم دو داور، تا سه دور", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه به پنل مدیریت");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/paper-tracks`);
    await say(page, "گام ۱ — روند داوری مقاله", "هر فراخوان مقاله به یک «روند» وصل است. روند تعیین می‌کند داوری چگونه انجام شود: چند داور، چند دور اصلاح، و چه کسی هویت چه کسی را ببیند.");
    await page.getByRole("button", { name: "روند جدید" }).click();
    const dlg = page.getByRole("dialog");
    await type(dlg.getByRole("textbox", { name: "نام", exact: true }), trackName);
    await say(page, "داوری دوسوکور", "در داوری دوسوکور نه نویسنده داوران را می‌شناسد و نه داوران نویسنده را؛ سامانه نام نویسنده را از دید داور پنهان می‌کند.");
    await dlg.getByRole("combobox", { name: "حالت داوری" }).selectOption("double_blind");
    await type(dlg.getByRole("spinbutton", { name: "حداکثر دور" }), "3");
    await type(dlg.getByRole("spinbutton", { name: "مهلت داور (روز)" }), "10");
    await type(dlg.getByRole("spinbutton", { name: "حداقل داور" }), "2");
    await say(page, "سه دور، ده روز، دو داور", "مقاله حداکثر سه بار می‌تواند برای اصلاح برگردد، هر داور ده روز مهلت دارد و برای تصمیم دست‌کم دو داور لازم است.");
    await dlg.getByRole("button", { name: "ذخیره" }).click();
    await expect(page.getByText(trackName).first()).toBeVisible();
    await pause(page);
  });

  test("۲. همایش با فراخوان مقاله و مراحل کامل پس از پذیرش", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه به پنل مدیریت");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/events`);
    await say(page, "گام ۲ — ساخت همایش", "همایش یک رویداد است با امکانات بیشتر: فراخوان مقاله، گروه‌های ثبت‌نام، کارگاه، غذا و اسکان، همراه، برنامه، ورود و گواهی.");
    await page.getByRole("link", { name: "رویداد جدید" }).or(page.getByRole("button", { name: "رویداد جدید" })).first().click();
    await noTour(page);
    await type(page.getByRole("textbox", { name: "عنوان", exact: true }), eventTitle);
    await type(page.getByRole("textbox", { name: "دسته‌بندی", exact: true }), "همایش");
    await type(page.getByRole("textbox", { name: "برگزارکننده", exact: true }), "دانشکده فنی");
    await type(page.getByRole("textbox", { name: "مکان", exact: true }), "سالن همایش‌های دانشکده فنی");
    await type(page.getByLabel("ظرفیت").first(), "200");

    await say(page, "فراخوان مقاله", "با انتخاب روند داوری، این رویداد مقاله می‌پذیرد. حالت داوری (دوسوکور) از همان روند می‌آید.");
    await selectByText(page.getByRole("combobox", { name: "روند داوری مقاله‌ها" }), trackName);
    await say(page, "مراحل پس از ارسال مقاله", "«بررسی اولیه» یعنی مدیر پیش از داوری کامل بودن مقاله را بررسی می‌کند. بعد از پذیرش: تعیین نوع ارائه، نسخه نهایی، پرداخت هزینه مقاله و در پایان ثبت‌نام خودکار نویسنده در همایش.");
    await expect(page.getByRole("checkbox", { name: /^بررسی اولیه/ })).toBeChecked();
    await page.getByRole("checkbox", { name: /^تعیین نوع ارائه/ }).check();
    await page.getByRole("checkbox", { name: /^نسخه نهایی/ }).check();
    await type(page.getByRole("spinbutton", { name: "مهلت (روز پس از پذیرش)" }), "10");
    await page.getByRole("checkbox", { name: /^هزینه مقاله/ }).check();
    await type(page.getByRole("textbox", { name: "مبلغ (ریال)" }), "2000000");
    await page.getByRole("checkbox", { name: /^ثبت‌نام خودکار در رویداد/ }).check();
    await expect(page.getByRole("list", { name: "ترتیب مراحل" })).toContainText("پرداخت");
    await say(page, "ترتیب مراحل", "سامانه ترتیب مراحل را خودش نشان می‌دهد تا برگزارکننده ببیند نویسنده از ارسال تا قطعی شدن از چه گام‌هایی می‌گذرد.");
    await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
    await page.waitForURL(/\/events\/[0-9a-f-]{36}/);
    eventId = page.url().match(/\/events\/([0-9a-f-]{36})/)![1]!;
    await say(page, "همایش در وضعیت پیش‌نویس ذخیره شد", "تا انتشار، کسی بیرون از پنل آن را نمی‌بیند. فراخوان مقاله هم باید جداگانه توسط مدیر دانشگاه تأیید شود.");
  });

  test("۳. روزهای همایش و گروه‌های ثبت‌نام", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه به پنل مدیریت");
    await page.goto(panelEvent());
    await noTour(page);
    await tab(page, "ثبت‌نام و تعرفه");
    await say(page, "گام ۳ — روزهای همایش", "همایش دو روزه است. کارگاه‌ها، وعده‌های غذا و نشست‌ها بعداً به همین روزها وصل می‌شوند.");
    const daysCard = page.getByRole("region", { name: "روزهای همایش" });
    for (const d of days) {
      await daysCard.getByRole("button", { name: "افزودن روز" }).click();
      await pickNextMonthDay(page, daysCard.getByRole("button", { name: new RegExp(`^روز ${fa(d.n)}`) }), d.date);
      await type(daysCard.getByRole("textbox", { name: "عنوان روز" }).nth(d.n - 1), d.title);
    }
    await daysCard.getByRole("button", { name: "ذخیره", exact: true }).click();
    await expect(page.getByText("روزهای همایش ذخیره شد.")).toBeVisible();

    await say(page, "گروه‌های ثبت‌نام (بلیت)", "هر گروه قیمت و شرط خودش را دارد: گروه دانشجویی فقط برای اعضای دانشگاه است، گروه دوم برای همه‌ی دارندگان حساب.");
    const ticketsCard = page.getByRole("region", { name: "گروه‌های ثبت‌نام" });
    for (const t of tickets) {
      await ticketsCard.getByRole("button", { name: "گروه تازه" }).click();
      await type(ticketsCard.getByRole("textbox", { name: "عنوان گروه", exact: true }), t.title);
      await type(ticketsCard.getByRole("textbox", { name: "توضیح کوتاه", exact: true }), t.note);
      await type(ticketsCard.getByLabel("مبلغ (ریال)"), t.amount);
      await ticketsCard.getByRole("combobox", { name: "چه کسانی" }).selectOption(t.who);
      await ticketsCard.getByRole("button", { name: "ذخیره گروه" }).click();
      await expect(page.getByText("گروه ثبت‌نام ذخیره شد.").first()).toBeVisible();
      await expect(ticketsCard.getByText(t.title, { exact: true }).first()).toBeVisible();
    }
    await pause(page);
  });

  test("۴. کارگاه‌ها، غذا، اسکان، همراه و کد تخفیف", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه به پنل مدیریت");
    await page.goto(panelEvent());
    await noTour(page);
    await tab(page, "ثبت‌نام و تعرفه");

    await say(page, "گام ۴ — کارگاه‌های آموزشی", "کارگاه ظرفیت و هزینه‌ی جدا دارد و هنگام ثبت‌نام انتخاب می‌شود. برای کارگاه گواهی جداگانه صادر می‌شود.");
    const wsCard = page.getByRole("region", { name: "کارگاه‌های آموزشی" });
    for (const w of workshops) {
      await wsCard.getByRole("button", { name: "کارگاه تازه" }).click();
      await type(wsCard.getByRole("textbox", { name: "عنوان کارگاه" }), w.title);
      await type(wsCard.getByRole("textbox", { name: "مدرس" }), w.presenter);
      await selectByText(wsCard.getByRole("combobox", { name: "روز همایش" }), days[w.day]!.title);
      await type(wsCard.getByRole("textbox", { name: "سالن / محل" }), w.room);
      await type(wsCard.getByRole("spinbutton", { name: "ظرفیت" }), w.capacity);
      await type(wsCard.getByRole("spinbutton", { name: "هزینه (ریال)" }), w.amount);
      await wsCard.getByRole("checkbox", { name: "برای این کارگاه گواهی صادر شود" }).check();
      if (w.companions) await wsCard.getByRole("checkbox", { name: "همراهان هم می‌توانند ثبت‌نام کنند" }).check();
      await wsCard.getByRole("button", { name: "ذخیره کارگاه" }).click();
      await expect(page.getByText("کارگاه ذخیره شد.").first()).toBeVisible();
      await expect(wsCard.getByText(w.title).first()).toBeVisible();
    }

    await say(page, "غذا و اسکان", "ناهار هر روز جداگانه و اسکان برای هر شب تعریف می‌شود. «حداکثر تعداد برای هر نفر» اجازه می‌دهد برای همراهان هم سفارش داده شود.");
    const adCard = page.getByRole("region", { name: "غذا، اسکان و سایر موارد" });
    for (const a of addons) {
      await adCard.getByRole("button", { name: "مورد تازه" }).click();
      await adCard.getByRole("combobox", { name: "نوع" }).selectOption(a.kind);
      if (a.day >= 0) await selectByText(adCard.getByRole("combobox", { name: "روز همایش" }), days[a.day]!.title);
      await type(adCard.getByRole("textbox", { name: "عنوان", exact: true }), a.title);
      await type(adCard.getByRole("spinbutton", { name: "هزینه (ریال)" }), a.amount);
      await type(adCard.getByRole("spinbutton", { name: "حداکثر تعداد برای هر نفر" }), a.max);
      await adCard.getByRole("checkbox", { name: "همراهان هم می‌توانند بردارند" }).check();
      await adCard.getByRole("button", { name: "ذخیره", exact: true }).click();
      await expect(adCard.getByText(a.title).first()).toBeVisible();
    }

    await say(page, "همراهان", "شرکت‌کننده می‌تواند تا دو همراه بیاورد؛ هر همراه هزینه‌ی خودش را دارد و می‌تواند کارگاه یا غذای مجاز برای همراهان را بردارد.");
    const coCard = page.getByRole("region", { name: "همراهان" });
    await coCard.getByRole("checkbox", { name: "آوردن همراه مجاز است" }).check();
    await type(coCard.getByRole("spinbutton", { name: "هزینه هر همراه (ریال)" }), "500000");
    await type(coCard.getByRole("spinbutton", { name: "حداکثر تعداد همراه" }), "2");
    await coCard.getByRole("button", { name: "ذخیره", exact: true }).click();
    await expect(page.getByText("تنظیمات همراهان ذخیره شد.")).toBeVisible();

    await say(page, "کد تخفیف ثبت‌نام زودهنگام", "کد EARLY20 بیست درصد از کل سبد کم می‌کند؛ هر نفر فقط یک بار و در کل پنجاه بار قابل استفاده است.");
    const dcCard = page.getByRole("region", { name: "کدهای تخفیف" });
    await dcCard.getByRole("button", { name: "کد تازه" }).click();
    await type(dcCard.getByRole("textbox", { name: "کد" }), discount.code);
    await dcCard.getByRole("combobox", { name: "نوع" }).selectOption("percent");
    await type(dcCard.getByLabel("درصد"), discount.percent);
    await type(dcCard.getByLabel("سقف کل استفاده"), "50");
    await dcCard.getByRole("button", { name: "ذخیره کد" }).click();
    await expect(page.getByText("کد تخفیف ذخیره شد.")).toBeVisible();
    await pause(page);
  });

  test("۵. برنامه: نشست افتتاحیه", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه به پنل مدیریت");
    await page.goto(panelEvent());
    await noTour(page);
    await tab(page, "برنامه و نشست‌ها");
    await say(page, "گام ۵ — برنامه‌ی همایش", "برنامه از نشست‌ها ساخته می‌شود. هر نشست روز، ساعت، سالن و رئیس دارد؛ بعداً مقاله‌های پذیرفته‌شده در نشست‌ها قرار می‌گیرند.");
    const day1 = page.getByRole("region", { name: days[0]!.title });
    await day1.getByRole("button", { name: "نشست تازه" }).click();
    await type(page.getByRole("textbox", { name: "عنوان نشست" }), "نشست تخصصی یادگیری ماشین");
    await type(page.getByRole("textbox", { name: "سالن یا کلاس" }), "سالن اصلی");
    await page.getByLabel("ساعت شروع").fill("10:00");
    await page.getByLabel("ساعت پایان").fill("12:00");
    await type(page.getByRole("textbox", { name: "رئیس نشست یا دبیر" }), "دکتر محمد رضایی");
    await page.getByRole("button", { name: "ذخیره‌ی نشست" }).click();
    await expect(page.getByText("نشست ذخیره شد.")).toBeVisible();
    await pause(page);
  });

  test("۶. تأیید فراخوان و باز کردن ثبت‌نام", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه به پنل مدیریت");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/paper-calls`);
    await say(page, "گام ۶ — تأیید فراخوان مقاله", "فراخوان مقاله تا تأیید مدیر دانشگاه (دارنده‌ی دسترسی «تأیید فراخوان») منتشر نمی‌شود؛ این کنترل جلوی فراخوان‌های بی‌کیفیت را می‌گیرد.");
    await page.getByRole("link", { name: new RegExp(eventTitle) }).click();
    await expect(page.getByText("در انتظار تأیید مدیر دانشگاه")).toBeVisible();
    await page.getByRole("button", { name: "تأیید فراخوان" }).click();
    await page.getByRole("button", { name: "تأیید", exact: true }).click();
    await expect(page.getByText("فراخوان تأیید شده است")).toBeVisible();

    await page.goto(panelEvent());
    await noTour(page);
    await say(page, "انتشار و باز کردن ثبت‌نام", "با انتشار، همایش در پرتال دیده می‌شود، ثبت‌نام باز می‌شود و ارسال مقاله آغاز می‌شود.");
    await page.getByRole("button", { name: "انتشار و باز کردن ثبت‌نام" }).click();
    const dlg = page.getByRole("dialog");
    if (await dlg.isVisible().catch(() => false)) await dlg.getByRole("button").filter({ hasText: /انتشار|باز کردن|تأیید/ }).first().click();
    await expect(page.getByText("ثبت‌نام باز").first()).toBeVisible();
  });

  test("۷. بازدیدکننده‌ی مهمان صفحه‌ی همایش را می‌بیند", async ({ page }) => {
    await page.goto(`${WEB}/${TENANT}/events`);
    await say(page, "گام ۷ — نگاه یک بازدیدکننده", "بدون ورود به سامانه، هر کسی صفحه‌ی همایش، فراخوان، تعرفه‌ها و برنامه را می‌بیند.");
    await expect(page.getByRole("link", { name: new RegExp(eventTitle) }).getByText("فراخوان مقاله")).toBeVisible();
    await page.getByRole("link", { name: new RegExp(eventTitle) }).click();
    await page.waitForURL(/\/events\/[0-9a-f-]{36}/);
    await noTour(page);
    await expect(page.getByRole("heading", { name: eventTitle }).first()).toBeVisible();
    await expect(page.getByRole("region", { name: "فراخوان مقاله" })).toBeVisible();
    await say(page, "فراخوان و مراحل مقاله", "مراحل مقاله همان‌طور که برگزارکننده تعریف کرده نمایش داده می‌شود. برای ارسال مقاله باید وارد شد.");
    await page.getByRole("region", { name: "فراخوان مقاله" }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("link", { name: "ورود برای ارسال مقاله" })).toBeVisible();
    await pause(page);
  });

  // ───────────────────────────── papers ─────────────────────────────

  test("۸. نویسنده مقاله را با چکیده، کلیدواژه و نویسنده‌ی همکار می‌فرستد", async ({ page }) => {
    await signIn(page, "web", author.mobile, author.password, "نویسنده (دانشجوی دانشگاه) به پرتال");
    await page.goto(portalEvent());
    await noTour(page);
    await say(page, "گام ۸ — ارسال مقاله", "نویسنده از صفحه‌ی همایش وارد فرم ارسال مقاله می‌شود؛ روند داوری از فراخوان می‌آید و انتخاب‌کردنی نیست.");
    await page.getByRole("link", { name: "ارسال مقاله به همایش" }).click();
    await expect(page.getByRole("heading", { name: "ارسال مقاله به همایش" })).toBeVisible();
    await noTour(page);
    await type(page.getByRole("textbox", { name: "عنوان مقاله", exact: true }), paperTitle);
    await page.getByRole("combobox", { name: "مقطع تحصیلی مرتبط", exact: true }).selectOption("msc");
    await type(page.getByRole("textbox", { name: "حوزه موضوعی" }), "یادگیری ماشین");
    await type(page.getByRole("textbox", { name: "چکیده" }), "در این مقاله روشی برای خوشه‌بندی برخط داده‌های جریانی پیشنهاد می‌شود که با یادگیری عمیق، تغییر توزیع داده را تشخیص می‌دهد.");
    await type(page.getByRole("textbox", { name: "کلیدواژه‌ها" }), "خوشه‌بندی، داده جریانی، یادگیری عمیق");
    await say(page, "نویسنده‌ی همکار", "نام نویسندگان همکار روی مقاله و گواهی می‌آید؛ در داوری دوسوکور از داوران پنهان می‌ماند.");
    await page.getByRole("button", { name: "افزودن نویسنده همکار" }).click();
    await type(page.getByRole("textbox", { name: "نام نویسنده همکار 1" }), "دکتر حسین کاظمی");
    await type(page.getByRole("textbox", { name: "وابستگی سازمانی 1" }), "دانشکده فنی");
    await page.locator('input[type="file"]').first().setInputFiles({ name: "paper-v1.pdf", mimeType: "application/pdf", buffer: await pdf("Streaming clustering v1") });
    await expect(page.getByText("paper-v1.pdf")).toBeVisible();
    await say(page, "فایل مقاله", "فایل از نظر نوع و حجم بررسی می‌شود. در داوری دوسوکور، سامانه نسخه‌ای بی‌نام از فایل برای داوران می‌سازد.");
    await page.getByRole("button", { name: "ارسال مقاله", exact: true }).click();
    await page.waitForURL(/\/papers\/[0-9a-f-]{36}/);
    paperId = page.url().match(/\/papers\/([0-9a-f-]{36})/)![1]!;
    await expect(page.getByText(/شناسه پیگیری: P-/)).toBeVisible();
    await say(page, "شناسه پیگیری", "مقاله ثبت شد و یک شناسه پیگیری گرفت. از اینجا نویسنده وضعیت مقاله را در هر مرحله می‌بیند.");
  });

  test("۹. بررسی اولیه: مدیر اصلاح قالب را می‌خواهد", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر همایش به پنل مدیریت");
    await page.goto(panelEvent());
    await noTour(page);
    await say(page, "گام ۹ — مقاله‌های ارسالی", "مدیر همایش فهرست مقاله‌های همین فراخوان را می‌بیند.");
    await page.getByRole("link", { name: /مقاله‌های ارسالی \(۱\)/ }).click();
    await page.getByRole("link", { name: paperTitle }).click();
    await say(page, "بررسی اولیه", "پیش از داوری، مدیر بررسی می‌کند مقاله کامل و مطابق قالب باشد. سه انتخاب دارد: ارجاع به داوری، درخواست اصلاح اولیه، یا رد.");
    await page.getByRole("button", { name: "درخواست اصلاح اولیه" }).click();
    const dlg = page.getByRole("dialog");
    await type(dlg.getByRole("textbox", { name: "آنچه باید اصلاح شود" }), "مقاله را در قالب همایش تنظیم کنید و چکیده‌ی انگلیسی را اضافه کنید.");
    await type(dlg.getByRole("spinbutton", { name: "مهلت (روز)" }), "7");
    await dlg.getByRole("button", { name: "ارسال برای نویسنده" }).click();
    await expect(page.getByText("درخواست اصلاح برای نویسنده فرستاده شد.")).toBeVisible();
    await say(page, "مقاله به نویسنده برگشت", "نویسنده پیامک و اعلان می‌گیرد و هفت روز برای ارسال نسخه‌ی اصلاح‌شده فرصت دارد.");
  });

  test("۱۰. نویسنده نسخه‌ی اصلاح‌شده‌ی اولیه را می‌فرستد", async ({ page }) => {
    await signIn(page, "web", author.mobile, author.password, "نویسنده به پرتال");
    await page.goto(`${WEB}/${TENANT}/papers/${paperId}`);
    await noTour(page);
    await say(page, "گام ۱۰ — اصلاح اولیه", "نویسنده توضیح مدیر و مهلت را می‌بیند و نسخه‌ی تازه را بارگذاری می‌کند.");
    const revise = page.getByRole("region", { name: "ارسال نسخه اصلاح‌شده" });
    await revise.locator('input[type="file"]').first().setInputFiles({ name: "paper-v2.pdf", mimeType: "application/pdf", buffer: await pdf("Streaming clustering v2") });
    await expect(page.getByText("paper-v2.pdf")).toBeVisible();
    await type(revise.getByRole("textbox", { name: "پاسخ به نظر داوران" }), "قالب همایش اعمال و چکیده‌ی انگلیسی اضافه شد.");
    await revise.getByRole("button", { name: "ارسال برای دور بعد" }).click();
    await expect(revise).toHaveCount(0);
    await pause(page);
  });

  test("۱۱. ارجاع به داوری و دعوت یک داور عضو و یک داور مهمان", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر همایش به پنل مدیریت");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/papers/${paperId}`);
    await say(page, "گام ۱۱ — ارجاع به داوری", "نسخه‌ی اصلاح‌شده رسید و کامل است؛ مدیر آن را به داوری می‌فرستد.");
    const toReview = page.getByRole("button", { name: "ارجاع به داوری", exact: true });
    if (await toReview.isVisible().catch(() => false)) await toReview.click();
    await say(page, "دعوت داور عضو", "داوران عضو دانشگاه از فهرست انتخاب می‌شوند. سامانه هم‌واحد بودن با نویسنده را به‌عنوان تضاد منافع احتمالی هشدار می‌دهد و تأیید صریح می‌خواهد.");
    await page.getByRole("button", { name: "دعوت داور", exact: true }).click();
    await page.getByRole("checkbox", { name: reviewer.name }).check();
    const ack = page.getByRole("checkbox", { name: /بررسی کردم و دعوت را تأیید می‌کنم/ });
    if (await ack.isVisible().catch(() => false)) await ack.check();
    await pause(page);
    await page.getByRole("button", { name: /دعوت ۱ داور/ }).click();
    await expect(page.getByText("دعوت داوری فرستاده شد.")).toBeVisible();

    await say(page, "داور مهمان", "داوری از بیرون دانشگاه بدون حساب کاربری، با یک لینک یک‌بارمصرف و محدود به همین مقاله داوری می‌کند.");
    await page.getByRole("button", { name: "داور مهمان", exact: true }).click();
    await type(page.getByRole("textbox", { name: "نام", exact: true }), guests[0]!);
    await page.getByRole("button", { name: "ساخت لینک دعوت", exact: true }).click();
    const link = await page.getByRole("textbox", { name: "لینک دعوت" }).inputValue();
    expect(link).toMatch(/\/review\/[A-Za-z0-9_-]+$/);
    await pause(page);
    await page.keyboard.press("Escape");

    // round 1: the member reviewer asks for major revision
    await signIn(page, "panel", reviewer.mobile, reviewer.password, "داور عضو به پنل");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/reviews`);
    await say(page, "داور عضو — دور اول", "داور دعوت را می‌بیند؛ می‌پذیرد یا رد می‌کند. پس از پذیرش، فقط نسخه‌ی بی‌نام مقاله را می‌بیند.");
    await page.getByRole("link", { name: paperTitle }).first().click();
    await page.getByRole("button", { name: "می‌پذیرم", exact: true }).click();
    await expect(page.getByText("هویت نویسنده در این داوری پنهان است.")).toBeVisible();
    await page.getByLabel("اصلاح اساسی").check();
    await type(page.getByRole("textbox", { name: "نظر برای نویسنده", exact: true }), "روش جالب است اما مقایسه با روش‌های پایه و آزمایش روی مجموعه‌داده‌ی دوم لازم است.");
    await say(page, "توصیه‌ی داور: اصلاح اساسی", "نظر داور توصیه است و تصمیم نهایی با مدیر همایش است.");
    await page.getByRole("button", { name: "ثبت نظر", exact: true }).click();
    await expect(page.getByText("نظر شما ثبت شد")).toBeVisible();
    expect(await page.locator("main").innerText()).not.toContain(author.name);

    // round 1: the guest reviewer, through the one-time link
    await page.context().clearCookies();
    await page.goto(link.replace(/^https?:\/\/[^/]+/, WEB));
    await say(page, "داور مهمان — دور اول", "داور مهمان با همان لینک، بدون ورود، دعوت را می‌پذیرد و نظر می‌دهد.");
    await page.getByRole("button", { name: "می‌پذیرم", exact: true }).click();
    await page.getByLabel("اصلاح جزئی").check();
    await type(page.getByRole("textbox", { name: "نظر برای نویسنده", exact: true }), "نوشتار روان است؛ بخش کارهای مرتبط کوتاه است.");
    await page.getByRole("button", { name: "ثبت نظر", exact: true }).click();
    await expect(page.getByText("نظر شما ثبت شد")).toBeVisible();
  });

  test("۱۲. تصمیم دور اول: اصلاح اساسی", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر همایش به پنل مدیریت");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/papers/${paperId}`);
    await say(page, "گام ۱۲ — تصمیم دور اول", "مدیر هر دو نظر را با نام داوران می‌بیند. نویسنده بعداً فقط «داور ۱» و «داور ۲» را خواهد دید.");
    await expect(page.getByText(reviewer.name).first()).toBeVisible();
    await page.getByRole("combobox", { name: "تصمیم", exact: true }).selectOption("major_revision");
    await type(page.getByRole("spinbutton", { name: "مهلت اصلاح (روز)" }), "21");
    await type(page.getByRole("textbox", { name: "یادداشت برای نویسنده", exact: true }), "لطفاً مقایسه با روش‌های پایه و آزمایش دوم را اضافه کنید و به نظر هر داور پاسخ دهید.");
    await page.getByRole("button", { name: "ثبت تصمیم", exact: true }).click();
    await expect(page.getByText("تصمیم ثبت و به نویسنده اطلاع داده شد.")).toBeVisible();
  });

  test("۱۳. نویسنده با نامه‌ی پاسخ به داوران، نسخه‌ی دور دوم را می‌فرستد", async ({ page }) => {
    await signIn(page, "web", author.mobile, author.password, "نویسنده به پرتال");
    await page.goto(`${WEB}/${TENANT}/papers/${paperId}`);
    await noTour(page);
    await say(page, "گام ۱۳ — نظر داوران", "نویسنده نظر داوران را بدون نامشان می‌بیند و برای اصلاح ۲۱ روز فرصت دارد.");
    await expect(page.getByText("داور ۱").first()).toBeVisible();
    expect(await page.locator("main").innerText()).not.toContain(reviewer.name);
    const revise = page.getByRole("region", { name: "ارسال نسخه اصلاح‌شده" });
    await revise.locator('input[type="file"]').first().setInputFiles({ name: "paper-v3.pdf", mimeType: "application/pdf", buffer: await pdf("Streaming clustering v3") });
    await expect(page.getByText("paper-v3.pdf")).toBeVisible();
    await type(revise.getByRole("textbox", { name: "پاسخ به نظر داوران" }), "داور ۱: مقایسه با سه روش پایه و آزمایش دوم اضافه شد. داور ۲: بخش کارهای مرتبط گسترش یافت.");
    await say(page, "نامه‌ی پاسخ", "نامه‌ی پاسخ برای داوران دور بعد هم نمایش داده می‌شود تا ببینند چه چیزی تغییر کرده است.");
    await revise.getByRole("button", { name: "ارسال برای دور بعد" }).click();
    await expect(revise).toHaveCount(0);
  });

  test("۱۴. دور دوم داوری و پذیرش برای ارائه‌ی شفاهی", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر همایش به پنل مدیریت");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/papers/${paperId}`);
    await say(page, "گام ۱۴ — دور دوم", "نسخه‌ی اصلاح‌شده رسید. مدیر داوران دور دوم را دعوت می‌کند؛ اینجا همان داور عضو و یک داور مهمان تازه.");
    await page.getByRole("button", { name: "دعوت داور", exact: true }).click();
    await page.getByRole("checkbox", { name: reviewer.name }).check();
    const ack = page.getByRole("checkbox", { name: /بررسی کردم و دعوت را تأیید می‌کنم/ });
    if (await ack.isVisible().catch(() => false)) await ack.check();
    await page.getByRole("button", { name: /دعوت ۱ داور/ }).click();
    await expect(page.getByText("دعوت داوری فرستاده شد.")).toBeVisible();
    await page.getByRole("button", { name: "داور مهمان", exact: true }).click();
    await type(page.getByRole("textbox", { name: "نام", exact: true }), guests[1]!);
    await page.getByRole("button", { name: "ساخت لینک دعوت", exact: true }).click();
    const link = await page.getByRole("textbox", { name: "لینک دعوت" }).inputValue();
    await page.keyboard.press("Escape");

    await signIn(page, "panel", reviewer.mobile, reviewer.password, "داور عضو به پنل");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/reviews`);
    await say(page, "داور عضو — دور دوم", "داور نسخه‌ی تازه و نامه‌ی پاسخ نویسنده را می‌بیند.");
    await page.getByRole("link", { name: paperTitle }).first().click();
    await page.getByRole("button", { name: "می‌پذیرم", exact: true }).click();
    await page.getByLabel("پذیرش", { exact: true }).check();
    await type(page.getByRole("textbox", { name: "نظر برای نویسنده", exact: true }), "اصلاحات کامل است.");
    await page.getByRole("button", { name: "ثبت نظر", exact: true }).click();
    await expect(page.getByText("نظر شما ثبت شد")).toBeVisible();

    await page.context().clearCookies();
    await page.goto(link.replace(/^https?:\/\/[^/]+/, WEB));
    await say(page, "داور مهمان — دور دوم");
    await page.getByRole("button", { name: "می‌پذیرم", exact: true }).click();
    await page.getByLabel("پذیرش", { exact: true }).check();
    await type(page.getByRole("textbox", { name: "نظر برای نویسنده", exact: true }), "پذیرش؛ کار ارزشمندی است.");
    await page.getByRole("button", { name: "ثبت نظر", exact: true }).click();
    await expect(page.getByText("نظر شما ثبت شد")).toBeVisible();

    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر همایش به پنل مدیریت");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/papers/${paperId}`);
    await say(page, "تصمیم نهایی: پذیرش", "چون فراخوان «تعیین نوع ارائه» دارد، مدیر هنگام پذیرش نوع ارائه را هم انتخاب می‌کند: شفاهی، پوستر یا فقط چاپ.");
    await page.getByRole("combobox", { name: "تصمیم", exact: true }).selectOption("accept");
    await page.getByRole("combobox", { name: "نوع ارائه در همایش" }).selectOption("oral");
    await type(page.getByRole("textbox", { name: "یادداشت برای نویسنده", exact: true }), "تبریک؛ مقاله برای ارائه‌ی شفاهی پذیرفته شد. نسخه نهایی را بارگذاری کنید.");
    await page.getByRole("button", { name: "ثبت تصمیم", exact: true }).click();
    await expect(page.getByText("تصمیم ثبت و به نویسنده اطلاع داده شد.")).toBeVisible();
  });

  test("۱۵. نسخه‌ی نهایی، پرداخت هزینه‌ی مقاله و ثبت‌نام خودکار نویسنده", async ({ page }) => {
    await signIn(page, "web", author.mobile, author.password, "نویسنده به پرتال");
    await page.goto(`${WEB}/${TENANT}/papers/${paperId}`);
    await noTour(page);
    await say(page, "گام ۱۵ — پذیرفته شد", "نویسنده پذیرش و نوع ارائه را می‌بیند. حالا مراحل پس از پذیرش یکی‌یکی جلو می‌روند.");
    await expect(page.getByText("پذیرفته‌شده").first()).toBeVisible();
    await expect(page.getByText(/نوع ارائه: ارائه شفاهی/)).toBeVisible();
    await page.locator('input[type="file"]').first().setInputFiles({ name: "paper-final.pdf", mimeType: "application/pdf", buffer: await pdf("Camera ready") });
    await expect(page.getByText("paper-final.pdf")).toBeVisible();
    await say(page, "نسخه‌ی نهایی", "نسخه‌ی آماده‌ی چاپ با نام نویسندگان بارگذاری می‌شود.");
    await page.getByRole("button", { name: "ارسال نسخه نهایی" }).click();
    await say(page, "هزینه‌ی مقاله", "پس از نسخه‌ی نهایی، هزینه‌ی مقاله (۲٬۰۰۰٬۰۰۰ ریال) پرداخت می‌شود؛ تا پرداخت نشود مقاله قطعی نیست.");
    await page.getByRole("button", { name: "ایجاد درخواست پرداخت" }).or(page.getByRole("link", { name: "پرداخت هزینه مقاله" })).click();
    await payInSandbox(page);
    await expect(async () => {
      await page.goto(`${WEB}/${TENANT}/papers/${paperId}`);
      await expect(page.getByText("همه مراحل انجام شد و مقاله شما در همایش قطعی است.")).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 45_000 });
    await expect(page.getByText("در رویداد هم ثبت‌نام شدید")).toBeVisible();
    await say(page, "مقاله قطعی شد و نویسنده ثبت‌نام شد", "با پرداخت، همه‌ی مراحل تمام شد و سامانه نویسنده را خودکار در همایش ثبت‌نام کرد؛ نیازی به ثبت‌نام جداگانه نیست.");
  });

  test("۱۶. مقاله‌ی پذیرفته‌شده در برنامه‌ی همایش قرار می‌گیرد", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر همایش به پنل مدیریت");
    await page.goto(panelEvent());
    await noTour(page);
    await tab(page, "برنامه و نشست‌ها");
    await say(page, "گام ۱۶ — چیدن برنامه", "مقاله‌های پذیرفته‌شده در فهرست نشست قابل انتخاب‌اند؛ عنوان و ارائه‌دهنده خودکار پر می‌شود.");
    await page.getByRole("button", { name: "برنامه‌ی نشست" }).first().click();
    await page.getByRole("button", { name: "افزودن سخنرانی یا مقاله" }).first().click();
    await selectByText(page.getByRole("combobox", { name: "از مقالات پذیرفته‌شده" }), paperTitle);
    await page.getByLabel("ساعت", { exact: true }).fill("10:30");
    await page.getByLabel("تا ساعت").fill("10:50");
    await page.getByRole("button", { name: "افزودن", exact: true }).click();
    await expect(page.getByText("به نشست اضافه شد.")).toBeVisible();
    await pause(page);
  });

  // ───────────────────────────── attendees ─────────────────────────────

  test("۱۷. شرکت‌کننده با کارگاه، ناهار، اسکان، همراه و کد تخفیف ثبت‌نام و پرداخت می‌کند", async ({ page }) => {
    await signIn(page, "web", attendee.mobile, attendee.password, "شرکت‌کننده (دانشجو) به پرتال");
    await page.goto(portalEvent());
    await noTour(page);
    const reg = page.locator("#register");
    await reg.scrollIntoViewIfNeeded();
    await say(page, "گام ۱۷ — ثبت‌نام در همایش", "شرکت‌کننده اول گروه ثبت‌نام خود را انتخاب می‌کند؛ گروه‌هایی که شرطشان را ندارد قفل‌اند.");
    await reg.locator("label").filter({ hasText: tickets[0]!.title }).click();

    await say(page, "کارگاه، ناهار و اسکان", "کارگاه و وعده‌های غذا بر اساس روز دسته‌بندی شده‌اند. برای ناهار و اسکان تعداد هم انتخاب می‌شود.");
    const extras = reg.getByRole("region", { name: "کارگاه‌ها، غذا و اسکان" });
    await extras.getByRole("checkbox", { name: new RegExp(workshops[0]!.title) }).check();
    await extras.getByRole("button", { name: `افزودن ${addons[0]!.title}` }).click();
    await extras.getByRole("button", { name: `افزودن ${addons[1]!.title}` }).click();
    await extras.getByRole("button", { name: `افزودن ${addons[2]!.title}` }).click();
    await pause(page);

    await say(page, "افزودن همراه", "همراه با نام و نسبت ثبت می‌شود و می‌تواند کارگاه یا غذای مجاز برای همراهان را جداگانه بردارد.");
    await reg.getByRole("button", { name: "افزودن همراه" }).click();
    await type(reg.getByPlaceholder("نام و نام خانوادگی همراه"), companion.name);
    await type(reg.getByPlaceholder("نسبت"), companion.relation);
    const comp = reg.getByRole("region", { name: "همراهان" });
    await comp.getByRole("checkbox", { name: new RegExp(workshops[1]!.title) }).check();
    await comp.getByRole("button", { name: `افزودن ${addons[0]!.title}` }).click();
    await pause(page);

    await say(page, "کد تخفیف", "کد EARLY20 اعمال می‌شود؛ سامانه سبد را دوباره قیمت‌گذاری می‌کند و مبلغ نهایی را نشان می‌دهد.");
    await type(reg.getByLabel("کد تخفیف"), discount.code);
    await reg.getByRole("button", { name: "اعمال" }).click();
    await expect(reg.getByRole("alert")).toHaveCount(0);
    await pause(page);
    await say(page, "رفتن به پرداخت", "کل سبد — بلیت، کارگاه، غذا، اسکان و همراه، منهای تخفیف — در یک پرداخت.");
    await reg.getByRole("button", { name: /ثبت‌نام و پرداخت/ }).click();
    await payInSandbox(page);

    await expect(async () => {
      await page.goto(portalEvent());
      await expect(page.locator("#register").getByText("ثبت‌نام قطعی")).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 45_000 });
    await say(page, "ثبت‌نام قطعی شد", "پس از تأیید پرداخت، ثبت‌نام قطعی و کارت ورود صادر می‌شود.");
    await page.getByRole("link", { name: "کارت ورود من" }).click();
    await expect(page.getByRole("heading", { name: "کارت ورود" })).toBeVisible();
    await expect(page.locator("#main")).toContainText(/\b[A-Z0-9]{7}\b/);
    badgeCode = (await page.locator("#main").innerText()).match(/\b[A-Z0-9]{7}\b/)![0];
    await say(page, "کارت ورود", "کارت ورود شرکت‌کننده و همراهش، با کد و QR؛ دم در همین کد اسکن می‌شود.");
  });

  // ───────────────────────────── the day ─────────────────────────────

  test("۱۸. برگزارکننده ثبت‌نام‌ها را می‌بیند و ورود و تحویل‌ها را ثبت می‌کند", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "برگزارکننده به پنل مدیریت");
    await page.goto(panelEvent());
    await noTour(page);
    await tab(page, /^ثبت‌نام‌ها/);
    await say(page, "گام ۱۸ — فهرست ثبت‌نام‌ها", "نویسنده (ثبت‌نام خودکار) و شرکت‌کننده (ثبت‌نام با پرداخت) هر دو در فهرست‌اند.");
    await expect(page.getByText(author.name).first()).toBeVisible();
    await expect(page.getByText(attendee.name).first()).toBeVisible();

    await tab(page, "ورود و حضور");
    await say(page, "روز همایش: پذیرش دم در", "مسئول پذیرش کد کارت را با بارکدخوان یا دوربین می‌خواند؛ اینجا کد را تایپ می‌کنیم.");
    await type(page.getByPlaceholder("مثلاً 7K2M9QX"), badgeCode);
    await page.getByRole("button", { name: "جست‌وجو" }).click();
    await expect(page.getByText(attendee.name).first()).toBeVisible();
    await say(page, "حق‌های این شخص", "سامانه همه‌ی چیزهایی را که این شخص خریده نشان می‌دهد: ورود، کارگاه، ناهار و اسکان؛ هر کدام فقط به تعداد خریداری‌شده تحویل می‌شود.");
    await page.getByRole("button", { name: "ثبت ورود" }).click();
    await expect(page.getByText("ورود امروز ثبت شده است")).toBeVisible();
    await page.getByRole("button", { name: "تحویل" }).first().click();
    await expect(page.getByText(/ثبت شد\./).first()).toBeVisible();
    await pause(page);
  });

  test("۱۹. صدور گواهی و دیدن آن توسط شرکت‌کننده", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "برگزارکننده به پنل مدیریت");
    await page.goto(panelEvent());
    await noTour(page);
    await tab(page, "گواهینامه‌ها");
    await say(page, "گام ۱۹ — گواهی شرکت", "قالب گواهی یک بار طراحی می‌شود؛ گواهی فقط برای کسانی صادر می‌شود که حضورشان ثبت شده است.");
    await page.getByRole("button", { name: /شرکت در همایش/ }).click();
    await page.getByRole("button", { name: "ذخیره قالب" }).click();
    await expect(page.getByText("قالب گواهی ذخیره شد.")).toBeVisible();
    await page.getByRole("checkbox", { name: "فقط کسانی که حضورشان ثبت شده است" }).check();
    await page.getByRole("button", { name: "صدور" }).click();
    await expect(page.getByText(/گواهی صادر شد\./)).toBeVisible();

    await say(page, "گواهی ارائه‌ی مقاله", "نوع دیگری از گواهی برای نویسندگان مقاله‌های پذیرفته‌شده.");
    await page.getByRole("button", { name: /ارائه مقاله/ }).click();
    await page.getByRole("button", { name: "ذخیره قالب" }).click();
    await expect(page.getByText("قالب گواهی ذخیره شد.").first()).toBeVisible();
    await page.getByRole("button", { name: "صدور" }).click();
    await expect(page.getByText(/گواهی صادر شد\./).first()).toBeVisible();

    await signIn(page, "web", attendee.mobile, attendee.password, "شرکت‌کننده به پرتال");
    await page.goto(`${WEB}/${TENANT}/certificates`);
    await say(page, "گواهی‌های من", "شرکت‌کننده گواهی خود را می‌بیند، چاپ می‌کند و هر کسی می‌تواند اصالت آن را با کدش استعلام کند.");
    await expect(page.getByText(eventTitle).first()).toBeVisible();
    await page.getByRole("link", { name: "مشاهده و چاپ" }).first().click();
    await pause(page);
    await say(page, "پایان", "از تعریف روند داوری تا گواهی: همه‌ی مراحل همایش با موفقیت انجام شد ✓");
  });
});
