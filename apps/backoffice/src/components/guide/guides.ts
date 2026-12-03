import type { Guide } from "@uni/shared/ui/guide";

/**
 * In-panel guides. Each step points at an element marked `data-guide="<target>"` on a page of the
 * tenant panel; paths are relative to /t/<slug>. To add a guide, append it here and mark its
 * targets — the shared engine (@uni/shared/ui/guide) shows it, follows pages and remembers progress.
 */
const EVENTS = /^\/events$/;
const NEW_EVENT = /^\/events\/new$/;
const EVENT = /^\/events\/(?!new$)[^/]+$/;

export const GUIDES: Guide[] = [
  {
    id: "create-conference",
    title: "ساخت همایش",
    summary: "ساخت همایش یا وبینار، باز کردن ثبت‌نام و دریافت مقاله.",
    requires: "event.manage",
    // for now offered every time someone opens the events list or a new event
    offerOn: /^\/events(\/new)?$/,
    alwaysOffer: true,
    steps: [
      {
        page: EVENTS,
        href: "/events",
        target: "event-new",
        title: "رویداد جدید",
        body: "همایش، وبینار و کارگاه همه «رویداد» هستند. برای ساخت همایش از «رویداد جدید» شروع کنید.",
      },
      {
        page: NEW_EVENT,
        href: "/events/new",
        target: "event-details",
        title: "اطلاعات همایش",
        body: "عنوان را بنویسید و در «دسته‌بندی» نوع آن را مشخص کنید؛ مثلاً همایش یا وبینار. زمان شروع و پایان را انتخاب کنید و مکان یا «پیوند برخط» را وارد کنید. پیوند برخط فقط به ثبت‌نام‌شدگان نشان داده می‌شود.",
      },
      {
        page: NEW_EVENT,
        href: "/events/new",
        target: "event-visibility",
        title: "چه کسانی همایش را ببینند؟",
        body: "«فقط این دانشگاه» برای اعضای خودتان است، «دانشگاه‌های منتخب» برای همایش مشترک با دانشگاه‌های دیگر، و «عمومی» همایش را به همه نشان می‌دهد.",
      },
      {
        page: NEW_EVENT,
        href: "/events/new",
        target: "event-registration",
        title: "شرایط ثبت‌نام",
        body: "مشخص کنید چه کسانی می‌توانند ثبت‌نام کنند. ظرفیت و هزینه را خالی بگذارید تا نامحدود و رایگان باشد. با پر شدن ظرفیت، ثبت‌نام‌های بعدی به فهرست انتظار می‌روند.",
      },
      {
        page: NEW_EVENT,
        href: "/events/new",
        target: "event-cfp",
        title: "فراخوان مقاله",
        body: "برای اینکه همایش مقاله بپذیرد، یک «روند داوری» انتخاب کنید؛ حالت داوری (مثلاً دوسوکور) از همان روند می‌آید. مراحل بعد از پذیرش مقاله را هم همین‌جا مشخص می‌کنید. مهلت ارسال مقاله اختیاری است.",
        link: { href: "/paper-tracks", label: "روند داوری ندارید؟ یکی بسازید" },
      },
      {
        page: NEW_EVENT,
        href: "/events/new",
        target: "event-save",
        title: "ذخیره پیش‌نویس",
        body: "با ذخیره، همایش به‌صورت پیش‌نویس ساخته می‌شود و هنوز برای کسی نمایش داده نمی‌شود.",
        action: "برای ادامه، «ذخیره پیش‌نویس» را بزنید.",
      },
      {
        page: EVENT,
        target: "event-publish",
        title: "انتشار و باز کردن ثبت‌نام",
        body: "با این دکمه همایش در سایت دانشگاه دیده می‌شود و اعضا می‌توانند ثبت‌نام کنند و مقاله بفرستند. «فقط اعلام» همایش را بدون امکان ثبت‌نام نشان می‌دهد.",
        optional: true, // already published events have no such button
      },
      {
        page: EVENT,
        target: "call-status",
        title: "تأیید فراخوان مقاله",
        body: "فراخوان مقاله تا وقتی مدیری با دسترسی «تأیید فراخوان‌ها» تأییدش نکند، مقاله نمی‌پذیرد. اگر این دسترسی را دارید همین‌جا تأییدش کنید؛ وگرنه فراخوان در صف «تأیید فراخوان‌ها» منتظر می‌ماند.",
        optional: true, // only events with a call for papers
      },
      {
        page: EVENT,
        target: "event-tabs",
        title: "ثبت‌نام‌ها",
        body: "فهرست ثبت‌نام‌کنندگان، تأیید ثبت‌نام‌ها، ثبت حضور و خروجی فایل در زبانه‌ی «ثبت‌نام‌ها» است.",
      },
      {
        page: EVENT,
        target: "event-papers",
        title: "مقاله‌های ارسالی",
        body: "مقاله‌هایی که برای این همایش فرستاده می‌شوند اینجا شمرده می‌شوند. با این دکمه فهرستشان را می‌بینید و بررسی اولیه و تخصیص داور را انجام می‌دهید.",
        optional: true,
      },
      {
        page: EVENT,
        target: "event-page-tab",
        title: "صفحه همایش",
        body: "در زبانه‌ی «صفحه همایش» صفحه‌ی همایش در سایت را خودتان می‌چینید: بنر، تاریخ‌های مهم، سخنرانان، حامیان، فایل‌ها، اطلاعیه‌ها و متن آزاد. این زبانه را باز کنید و «بعدی» را بزنید.",
      },
      {
        page: EVENT,
        target: "event-page-rows",
        title: "چیدمان صفحه",
        body: "صفحه از ردیف‌ها ساخته می‌شود و هر ردیف یک نوار تمام‌عرض در سایت است. برای هر ردیف تعداد ستون‌ها و رنگ زمینه را انتخاب کنید، بخش‌ها را با کشیدن یا فهرست «جابه‌جایی» در هر ستون بگذارید، با فلش‌ها ترتیبشان را عوض کنید و با چشم پنهانشان کنید. با «ردیف تازه» ردیف اضافه کنید.",
        optional: true,
      },
      {
        page: EVENT,
        target: "event-page-add",
        title: "اجزای صفحه",
        body: "هر جزء (بنر، آمار، سخنرانان…) را از این جعبه بکشید و در ستون دلخواه رها کنید، یا رویش بزنید تا در ردیفی تازه اضافه شود؛ بعد با «ویرایش» محتوا و ظاهرش را تعیین کنید.",
        optional: true,
      },
      {
        page: EVENT,
        target: "event-page-save",
        title: "ذخیره و دیدن در سایت",
        body: "با «ذخیره صفحه» تغییرات در سایت دیده می‌شوند. با «مشاهده در سایت» نتیجه را ببینید؛ «بازگشت به چیدمان پیش‌فرض» هم صفحه را به حالت اول برمی‌گرداند.",
        optional: true,
      },
    ],
  },
];
