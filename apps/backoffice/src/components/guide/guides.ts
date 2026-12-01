/**
 * In-panel guides. Each step points at an element marked `data-guide="<target>"` on a page of the
 * tenant panel; paths are relative to /t/<slug>. To add a guide, append it here and mark its
 * targets — the engine (guide.tsx) handles showing, moving across pages and remembering progress.
 */
export interface GuideStep {
  /** Page this step lives on, matched against the path after /t/<slug>. */
  page: RegExp;
  /** Where "next"/"continue" can navigate to reach this step; omit for pages with ids (e.g. an event). */
  href?: string;
  /** `data-guide` value to highlight; without it the step is shown on its own. */
  target?: string;
  title: string;
  body: string;
  /** A side link, opened in a new tab so the half-filled form stays as it is. */
  link?: { href: string; label: string };
  /** The user moves on by doing this (e.g. saving); replaces the "next" button. */
  action?: string;
  /** Skip the step when its target is not on the page (e.g. a section that depends on settings). */
  optional?: boolean;
}

export interface Guide {
  id: string;
  title: string;
  summary: string;
  /** Permission needed to see the guide at all. */
  requires?: string;
  /** First-time visitors of this page are offered the guide. */
  offerOn?: RegExp;
  steps: GuideStep[];
}

const EVENTS = /^\/events$/;
const NEW_EVENT = /^\/events\/new$/;
const EVENT = /^\/events\/(?!new$)[^/]+$/;

export const GUIDES: Guide[] = [
  {
    id: "create-conference",
    title: "ساخت همایش",
    summary: "ساخت همایش یا وبینار، باز کردن ثبت‌نام و دریافت مقاله.",
    requires: "event.manage",
    offerOn: EVENTS,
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
    ],
  },
];
