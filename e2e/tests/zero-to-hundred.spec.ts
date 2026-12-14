import { expect, test, type Locator, type Page } from "@playwright/test";
import { ADMIN, BACKOFFICE, forceOtp, KNOWN_CODE, PNG, TENANT, uniqueMobile, WEB } from "./support";

/**
 * Zero to hundred, entirely through the UI and at a person's pace: on an empty system
 * (`CONFIRM_RESET=yes pnpm --filter @uni/api db:reset`) the platform admin creates the university,
 * the university admin builds its structure, workflow and staff, a student joins and files a
 * request that the expert approves, and finally pays for an event.
 *
 * Watch it:  E2E_HUMAN=1 pnpm test:e2e --headed tests/zero-to-hundred.spec.ts
 * E2E_HUMAN=1 types letter by letter and pauses between steps; a caption on each page says what is happening.
 */
const HUMAN = process.env.E2E_HUMAN === "1";
const TYPE_MS = HUMAN ? 110 : 0;
const PAUSE_MS = HUMAN ? 1_400 : 0;

test.describe.configure({ mode: "serial", timeout: HUMAN ? 600_000 : 120_000 });

test.describe("zero to hundred", () => {
  const universityName = "دانشگاه تهران";
  const expert = { mobile: uniqueMobile(), name: "زهرا کریمی", password: "Expert#E2e2026" };
  const student = { mobile: "", name: "سارا رحیمی", password: "Student#E2e2026" };
  const eventTitle = "کارگاه هوش مصنوعی کاربردی";
  let caseId = "";

  // ---- helpers: a visible caption, human typing and pauses ----
  async function say(page: Page, text: string) {
    await page.evaluate((t) => {
      let el = document.getElementById("e2e-caption");
      if (!el) {
        el = document.createElement("div");
        el.id = "e2e-caption";
        el.setAttribute("aria-hidden", "true");
        el.style.cssText =
          "position:fixed;inset-inline:0;bottom:16px;margin:auto;width:fit-content;max-width:90vw;z-index:2147483647;padding:10px 18px;border-radius:999px;background:#111827e6;color:#fff;font:600 15px/1.6 Vazirmatn,Tahoma,sans-serif;direction:rtl;box-shadow:0 8px 24px #0005;pointer-events:none";
        document.body.appendChild(el);
      }
      el.textContent = t;
    }, text);
    if (PAUSE_MS) await page.waitForTimeout(PAUSE_MS);
  }
  async function type(field: Locator, text: string) {
    await field.click();
    await field.fill("");
    if (TYPE_MS) await field.pressSequentially(text, { delay: TYPE_MS });
    else await field.fill(text);
  }
  const pause = (page: Page, ms = PAUSE_MS) => (ms ? page.waitForTimeout(ms) : Promise.resolve());

  async function signIn(page: Page, app: "web" | "panel", mobile: string, password: string, who: string) {
    await page.goto(app === "web" ? `${WEB}/${TENANT}/login` : `${BACKOFFICE}/login`);
    await say(page, `ورود ${who}`);
    await type(page.getByRole("textbox", { name: "شماره موبایل یا ایمیل", exact: true }), mobile);
    await type(page.getByRole("textbox", { name: "رمز عبور", exact: true }), password);
    await page.getByRole("button", { name: "ورود", exact: true }).click();
    await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  }

  test("۱. مدیر کل سامانه دانشگاه را می‌سازد و مدیرش را معرفی می‌کند", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر کل سامانه به پنل");
    await page.goto(`${BACKOFFICE}/platform/tenants`);
    await say(page, "ساخت دانشگاه جدید");
    await page.getByRole("button", { name: "سازمان جدید" }).click();
    const create = page.getByRole("dialog");
    await type(create.getByLabel("نام فارسی"), universityName);
    await type(create.getByLabel("نام انگلیسی"), "University of Tehran");
    await type(create.getByLabel("شناسه (زیردامنه)"), TENANT);
    await create.getByRole("button", { name: "ایجاد" }).click();
    await expect(page.getByText(`سازمان «${universityName}» در وضعیت پیش‌نویس ساخته شد.`)).toBeVisible();

    await page.getByRole("row").filter({ has: page.getByRole("cell", { name: TENANT, exact: true }) }).getByRole("link").first().click();
    await say(page, "معرفی مدیر دانشگاه");
    await page.getByRole("button", { name: "معرفی مدیر دانشگاه" }).click();
    const admin = page.getByRole("dialog");
    await type(admin.getByLabel("شماره موبایل"), ADMIN.mobile);
    await type(admin.getByLabel("نام و نام خانوادگی"), "مدیر آموزش دانشگاه");
    await admin.getByRole("button", { name: "معرفی" }).click();
    await expect(admin).toBeHidden();

    await say(page, "فعال‌سازی دانشگاه");
    await page.getByRole("button", { name: "فعال‌سازی" }).click();
    const reason = page.getByRole("dialog");
    await type(reason.getByLabel("دلیل"), "قرارداد امضا شد؛ شروع بهره‌برداری");
    await reason.getByRole("button", { name: "فعال‌سازی" }).click();
    await expect(page.getByText("فعال").first()).toBeVisible();
  });

  test("۲. مدیر دانشگاه ساختار سازمانی را می‌سازد", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/units`);
    await say(page, "ساخت دانشکده");
    await page.getByRole("button", { name: "دانشکده جدید" }).click();
    let dlg = page.getByRole("dialog");
    await type(dlg.getByLabel("نام فارسی"), "دانشکده فنی");
    await dlg.getByRole("button", { name: "ایجاد" }).click();
    await expect(page.getByText("دانشکده فنی").first()).toBeVisible();

    await say(page, "افزودن گروه آموزشی زیر دانشکده");
    await page.getByRole("button", { name: "زیرواحد" }).first().click();
    dlg = page.getByRole("dialog");
    await dlg.getByLabel("نوع").selectOption({ label: "گروه" });
    await type(dlg.getByLabel("نام فارسی"), "گروه مهندسی کامپیوتر");
    await dlg.getByRole("button", { name: "ایجاد" }).click();
    await expect(page.getByText("گروه مهندسی کامپیوتر").first()).toBeVisible();
  });

  test("۳. مدیر دانشگاه گردش‌کار «درخواست عمومی» را از قالب می‌سازد و منتشر می‌کند", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/workflows`);
    await say(page, "ساخت گردش‌کار از قالب آماده");
    await page.getByRole("button", { name: "از قالب آماده" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByText("درخواست عمومی دانشجویی").first().click();
    await pause(page);
    await dlg.getByRole("button", { name: "ساخت پیش‌نویس" }).click();
    await page.waitForURL(/\/workflows\/[0-9a-f-]{36}/);

    await say(page, "اعتبارسنجی تعریف گردش‌کار");
    await page.getByRole("button", { name: "اعتبارسنجی" }).click();
    await expect(page.getByText("تعریف معتبر است و آماده انتشار است.")).toBeVisible();
    await say(page, "انتشار نسخه‌ی اول");
    await page.getByRole("button", { name: "انتشار", exact: true }).first().click();
    const confirm = page.getByRole("dialog");
    await confirm.getByRole("button", { name: "انتشار", exact: true }).click();
    await expect(page.getByText(/منتشر/).first()).toBeVisible();
  });

  test("۴. مدیر دانشگاه کارشناس را دعوت می‌کند و نقشش را می‌دهد", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/memberships`);
    await say(page, "دعوت کارشناس آموزش");
    await page.getByRole("button", { name: /دعوت/ }).first().click();
    const dlg = page.getByRole("dialog");
    await dlg.getByLabel("نوع عضویت").selectOption("staff");
    await type(dlg.getByLabel("نام و نام خانوادگی"), expert.name);
    await type(dlg.getByLabel("شماره موبایل"), expert.mobile);
    await dlg.getByLabel("واحد").selectOption({ label: "دانشکده فنی" });
    await dlg.getByRole("button", { name: "ثبت و ارسال دعوت" }).click();
    await expect(dlg).toBeHidden();

    await page.goto(`${BACKOFFICE}/t/${TENANT}/memberships?status=active`);
    await page.getByRole("link", { name: expert.name }).click();
    await say(page, "دادن نقش «کارشناس» در کل دانشگاه");
    await page.getByRole("button", { name: "افزودن نقش" }).click();
    const role = page.getByRole("dialog");
    await role.getByLabel("نقش").selectOption({ label: "کارشناس" });
    await pause(page);
    await role.getByRole("button", { name: "ثبت" }).click();
    await expect(page.getByText("کارشناس").first()).toBeVisible();
  });

  test("۵. کارشناس با کد پیامکی رمز عبورش را تعیین می‌کند", async ({ page }) => {
    await page.goto(`${BACKOFFICE}/login/forgot`);
    await say(page, "کارشناس برای اولین ورود رمز عبور می‌سازد");
    await type(page.getByLabel("شماره موبایل"), expert.mobile);
    await page.getByRole("button", { name: /دریافت کد/ }).click();
    await expect(page.getByLabel("کد تأیید")).toBeVisible();
    await say(page, "کد پیامک (در حالت توسعه روی صفحه نمایش داده می‌شود)");
    await page.getByRole("button", { name: "درج کد" }).click();
    await page.getByRole("button", { name: "ادامه" }).click();
    await type(page.getByLabel("رمز عبور جدید"), expert.password);
    await type(page.getByLabel("تکرار رمز عبور"), expert.password);
    await page.getByRole("button", { name: "ذخیره رمز عبور" }).click();
    await expect(page.getByText("رمز عبور ذخیره شد و نشست‌های قبلی بسته شد.")).toBeVisible();
    await say(page, "رمز عبور کارشناس ذخیره شد");
  });

  test("۶. دانشجو در پرتال با کد پیامکی و مدرک ثبت‌نام می‌کند", async ({ page }) => {
    student.mobile = uniqueMobile();
    await page.goto(WEB);
    await say(page, "دانشجو صفحه‌ی اصلی سامانه را باز می‌کند");
    await page.goto(`${WEB}/${TENANT}/register`);
    await say(page, "انتخاب دانشکده");
    await page.getByLabel("دانشکده").selectOption({ index: 1 });
    await page.getByRole("button", { name: "ادامه" }).click();

    await say(page, "مشخصات دانشجو");
    await type(page.getByLabel("نام و نام خانوادگی"), student.name);
    await type(page.getByLabel("شماره دانشجویی"), `40311${student.mobile.slice(-3)}`);
    await page.getByLabel("مقطع تحصیلی").selectOption("msc");
    await page.getByRole("button", { name: "ادامه" }).click();

    await say(page, "تأیید شماره موبایل با کد پیامکی");
    await type(page.getByLabel("شماره موبایل"), student.mobile);
    await page.getByRole("button", { name: "دریافت کد تأیید" }).click();
    await expect(page.getByLabel("کد تأیید")).toBeVisible();
    await forceOtp(student.mobile, "register");
    await type(page.getByLabel("کد تأیید"), KNOWN_CODE);
    await page.getByRole("button", { name: "تأیید شماره" }).click();

    await say(page, "بارگذاری کارت دانشجویی");
    await page.locator("#doc-upload").setInputFiles({ name: "student-card.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByText("student-card.png")).toBeVisible();
    await page.getByRole("button", { name: "ادامه" }).click();

    await say(page, "تعیین رمز عبور و پذیرش قوانین");
    await type(page.getByRole("textbox", { name: "رمز عبور", exact: true }), student.password);
    await type(page.getByLabel("تکرار رمز عبور"), student.password);
    await page.getByLabel(/شرایط استفاده/).check();
    await page.getByRole("button", { name: "ثبت درخواست عضویت" }).click();
    await page.waitForURL(`**/${TENANT}/me**`);
    await say(page, "درخواست عضویت ثبت شد و منتظر بررسی است");
    await expect(page.getByText("در انتظار بررسی").first()).toBeVisible();
  });

  test("۷. مدیر دانشگاه عضویت دانشجو را تأیید می‌کند", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/memberships?status=pending_review`);
    await say(page, "صف درخواست‌های عضویت");
    await page.getByRole("link", { name: student.name }).click();
    await say(page, "بررسی مدارک و تأیید");
    await page.getByRole("button", { name: "تأیید عضویت" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "تأیید", exact: true }).click();
    await expect(page.getByText("عضویت تأیید شد", { exact: false })).toBeVisible();
  });

  test("۸. دانشجو درخواست «گواهی اشتغال به تحصیل» ثبت می‌کند", async ({ page }) => {
    await signIn(page, "web", student.mobile, student.password, "دانشجو به پرتال");
    await say(page, "عضویت فعال است");
    await expect(page.getByText("عضویت شما فعال است")).toBeVisible();
    await page.goto(`${WEB}/${TENANT}/cases/new`);
    await say(page, "ثبت درخواست جدید");
    await page.getByText("درخواست عمومی دانشجویی").first().click();
    await type(page.getByRole("textbox", { name: "عنوان", exact: true }), "گواهی اشتغال به تحصیل");
    await type(page.getByRole("textbox", { name: "موضوع", exact: true }), "گواهی برای نظام وظیفه");
    await type(page.getByRole("textbox", { name: "شرح درخواست", exact: true }), "برای ارائه به اداره نظام وظیفه نیاز دارم.");
    await page.getByRole("button", { name: "ثبت و ارسال" }).click();
    await page.waitForURL(/\/cases\/[0-9a-f-]{36}/);
    caseId = page.url().match(/cases\/([0-9a-f-]{36})/)![1]!;
    await say(page, "درخواست ثبت و به کارشناس ارجاع شد");
    await expect(page.getByText("درخواست شما ثبت و برای بررسی ارجاع شد.")).toBeVisible();
  });

  test("۹. کارشناس درخواست را در کارتابل می‌بیند و تأیید می‌کند", async ({ page }) => {
    await signIn(page, "panel", expert.mobile, expert.password, "کارشناس به پنل");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/tasks`);
    await say(page, "کارتابل کارشناس");
    await page.locator(`a[href="/t/${TENANT}/cases/${caseId}"]`).first().click();
    await expect(page.getByRole("heading", { name: "گواهی اشتغال به تحصیل" })).toBeVisible();
    await say(page, "نوشتن پیام برای دانشجو و تأیید");
    await type(page.getByRole("textbox", { name: "پیام به متقاضی", exact: true }), "گواهی تا دو روز کاری صادر می‌شود.");
    await page.getByRole("button", { name: "تأیید", exact: true }).click();
    await expect(page.getByText("تأییدشده").first()).toBeVisible();
  });

  test("۱۰. دانشجو نتیجه و اعلان را می‌بیند", async ({ page }) => {
    await signIn(page, "web", student.mobile, student.password, "دانشجو به پرتال");
    await page.goto(`${WEB}/${TENANT}/cases/${caseId}`);
    await say(page, "درخواست تأیید شده است");
    await expect(page.getByText("گواهی تا دو روز کاری صادر می‌شود.").first()).toBeVisible();
    await expect(async () => {
      await page.goto(`${WEB}/${TENANT}/notifications`);
      await expect(page.getByText(`پرونده ${caseId.slice(0, 8).toUpperCase()} تأیید شد`).first()).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await say(page, "اعلان تأیید رسید");
  });

  test("۱۱. مدیر دانشگاه یک رویداد پولی می‌سازد و ثبت‌نامش را باز می‌کند", async ({ page }) => {
    await signIn(page, "panel", ADMIN.mobile, ADMIN.password, "مدیر دانشگاه");
    await page.goto(`${BACKOFFICE}/t/${TENANT}/events`);
    await say(page, "ساخت رویداد جدید");
    await page.getByRole("link", { name: "رویداد جدید" }).or(page.getByRole("button", { name: "رویداد جدید" })).first().click();
    const noTour = page.getByRole("button", { name: "نه، ممنون" });
    if (await noTour.isVisible().catch(() => false)) await noTour.click();
    await type(page.getByRole("textbox", { name: "عنوان", exact: true }), eventTitle);
    await type(page.getByRole("textbox", { name: "دسته‌بندی", exact: true }), "کارگاه");
    await type(page.getByRole("textbox", { name: "مکان", exact: true }), "تالار اصلی دانشکده فنی");
    await type(page.getByRole("textbox", { name: "هزینه ثبت‌نام (ریال)", exact: true }), "2500000");
    await say(page, "ذخیره‌ی رویداد");
    await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
    await page.waitForURL(/\/events\/[0-9a-f-]{36}/);

    await say(page, "انتشار و باز کردن ثبت‌نام");
    await page.getByRole("button", { name: "انتشار و باز کردن ثبت‌نام" }).click();
    const dlg = page.getByRole("dialog");
    if (await dlg.isVisible().catch(() => false)) await dlg.getByRole("button").filter({ hasText: /انتشار|باز کردن|تأیید/ }).first().click();
    await expect(page.getByText("ثبت‌نام باز").first()).toBeVisible();
  });

  test("۱۲. دانشجو در رویداد ثبت‌نام می‌کند و از درگاه آزمایشی پرداخت می‌کند", async ({ page }) => {
    await signIn(page, "web", student.mobile, student.password, "دانشجو به پرتال");
    await page.goto(`${WEB}/${TENANT}/events`);
    await say(page, "فهرست رویدادها");
    await page.getByText(eventTitle).first().click();
    await say(page, "ثبت‌نام و رفتن به پرداخت");
    await expect(page.getByText("۲٬۵۰۰٬۰۰۰ ریال").first()).toBeVisible();
    await page.getByRole("button", { name: /ثبت‌نام و پرداخت/ }).click();
    await page.waitForURL(/\/payments\/[0-9a-f-]{36}$/);
    const paymentUrl = page.url();

    await say(page, "پرداخت آنلاین");
    await page.getByRole("button", { name: "پرداخت آنلاین" }).click();
    await page.waitForURL(/payment-sandbox\/SBX/);
    await say(page, "درگاه بانک (آزمایشی): پرداخت موفق");
    const [res] = await Promise.all([page.waitForResponse((r) => r.url().includes("/decide?outcome=success")), page.getByRole("link", { name: "پرداخت موفق" }).click()]);
    // the API's PORTAL_URL may point at another dev port: follow the bank's redirect on this portal
    const location = (await res.allHeaders())["location"]!;
    await page.goto(location.replace(/^https?:\/\/[^/]+/, WEB));
    await expect(page.getByText("پرداخت با موفقیت انجام شد")).toBeVisible();
    await say(page, "پرداخت تأیید شد؛ مشاهده‌ی رسید");
    await page.getByRole("link", { name: "مشاهده رسید" }).click();
    await expect(page.getByRole("heading", { name: "رسید پرداخت" })).toBeVisible();
    await pause(page);

    await say(page, "ثبت‌نام قطعی شد");
    await expect(async () => {
      await page.goto(paymentUrl.replace(/\/payments\/.*/, `/events`));
      await page.getByText(eventTitle).first().click();
      await expect(page.locator("#register").getByText("ثبت‌نام قطعی")).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 45_000 });
    await say(page, "پایان: از ساخت دانشگاه تا پرداخت، همه انجام شد ✓");
  });
});
