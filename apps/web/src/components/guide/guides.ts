import type { Guide } from "@uni/shared/ui/guide";

/**
 * Portal guides. Each step points at an element marked `data-guide="<target>"`; paths are relative
 * to /<slug>. The shared engine (@uni/shared/ui/guide) shows them, follows the visitor across pages
 * (including a sign-in in the middle) and remembers who has already seen them.
 */
const EVENT = /^\/events\/(?!mine$)[^/]+$/;
const NEW_PAPER = /^\/papers\/new$/;
const PAPER = /^\/papers\/(?!new$)[^/]+$/;

export const GUIDES: Guide[] = [
  {
    id: "event-register-and-submit",
    title: "ثبت‌نام و ارسال مقاله",
    summary: "ثبت‌نام در همایش یا وبینار و ارسال مقاله به آن، قدم‌به‌قدم.",
    offerOn: EVENT,
    offer: {
      title: "کمک می‌خواهید؟",
      body: "می‌خواهید قدم‌به‌قدم در ثبت‌نام این رویداد و ارسال مقاله همراهتان باشیم؟ بعداً هم از دکمه‌ی «راهنما» در بالای صفحه در دسترس است.",
      accept: "بله، کمکم کن",
      decline: "نه، خودم بلدم",
    },
    steps: [
      {
        page: EVENT,
        target: "event-info",
        title: "اطلاعات رویداد",
        body: "زمان، مکان یا پیوند برخط، ظرفیت و هزینه‌ی رویداد اینجاست. پیوند برخط بعد از ثبت‌نام به شما نشان داده می‌شود.",
      },
      {
        page: EVENT,
        target: "event-register",
        title: "ثبت‌نام",
        body: "از این بخش ثبت‌نام کنید. اگر وارد حساب نشده‌اید، اول «ورود و ثبت‌نام» را بزنید؛ بعد از ورود به همین صفحه برمی‌گردید و راهنما ادامه پیدا می‌کند. بعد از ثبت‌نام، کد ثبت‌نامتان همین‌جا نشان داده می‌شود.",
      },
      {
        page: EVENT,
        target: "event-cfp",
        title: "ارسال مقاله",
        body: "مهلت ارسال و نوع داوری مقاله اینجا نوشته شده است. اگر وارد حساب نشده‌اید، دکمه‌ی این بخش «ورود برای ارسال مقاله» است؛ اگر فراخوان برای همه باز باشد و عضو دانشگاه نیستید، با «ساخت حساب» فقط با شماره موبایل حساب بسازید.",
        action: "برای ادامه، «ارسال مقاله به همایش» را بزنید (اگر وارد نشده‌اید، «ورود برای ارسال مقاله»).",
        actionTarget: "event-submit, event-submit-login",
        actionUnavailable: "ارسال مقاله به این رویداد برای شما باز نیست؛ دلیلش در همین بخش نوشته شده است. اگر فکر می‌کنید باید باز باشد، با برگزارکننده تماس بگیرید.",
        optional: true,
        finishIfMissing: true, // a webinar without a call for papers ends at registration
      },
      {
        page: NEW_PAPER,
        target: "paper-details",
        title: "مشخصات مقاله",
        body: "عنوان و مقطع تحصیلی الزامی‌اند. چکیده و کلیدواژه‌ها به داوران کمک می‌کند مقاله را بهتر بشناسند.",
      },
      {
        page: NEW_PAPER,
        target: "paper-coauthors",
        title: "نویسندگان همکار",
        body: "اگر مقاله نویسنده‌ی دیگری هم دارد، نام و وابستگی سازمانی او را اضافه کنید.",
        optional: true,
      },
      {
        page: NEW_PAPER,
        target: "paper-file",
        title: "فایل مقاله",
        body: "فایل PDF یا Word مقاله را بارگذاری کنید (حداکثر ۳۰ مگابایت). در داوری دوسوکور نام خودتان را داخل متن مقاله ننویسید؛ اطلاعات نویسنده از مشخصات فایل خودکار پاک می‌شود.",
      },
      {
        page: NEW_PAPER,
        target: "paper-submit",
        title: "ارسال",
        body: "بعد از ارسال، شناسه‌ی پیگیری صادر می‌شود و مقاله در صف بررسی قرار می‌گیرد.",
        action: "برای ارسال، «ارسال مقاله» را بزنید.",
      },
      {
        page: PAPER,
        target: "paper-status",
        title: "مقاله ثبت شد",
        body: "شناسه‌ی پیگیری و وضعیت مقاله اینجاست. هر تغییر در داوری را با اعلان خبر می‌دهیم و این صفحه همیشه از «مقالات من» در دسترس است.",
      },
      {
        page: PAPER,
        target: "paper-steps",
        title: "مراحل همایش",
        body: "مراحل بعدی این مقاله در همایش، مثل داوری، پذیرش و نسخه‌ی نهایی، اینجا نشان داده می‌شود.",
        optional: true,
      },
    ],
  },
];
