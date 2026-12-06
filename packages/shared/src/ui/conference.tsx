"use client";

import { ArrowLeft, ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Download, ExternalLink, FileText, MapPin, Maximize2, Pause, Play, Users, Video, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { fmtBytes, fmtDate, fmtDateTime, fmtNum, fmtRial, toFaDigits } from "@uni/shared/format";
import { EVENT_STATUS } from "@uni/shared/labels";
import { Badge } from "@uni/shared/ui/badge";
import type { AnnouncementsPageSection, BannerPageSection, CtaPageSection, StatsPageSection, DatesPageSection, DownloadsPageSection, EventDetail, EventPageSection, LinksPageSection, PeoplePageSection, RowBackground, RowLayout, SectionAlign, SectionVariant, SliderPageSection, SponsorsPageSection, TextPageSection } from "@uni/shared/types";
import { HERO_PILL, HeroBackdrop, HeroCurve } from "./hero-band";

/**
 * Conference page building blocks, shared by the site and the panel's live preview. Editorial
 * rather than dashboard: large headings, generous space, one strong accent per block — in the
 * site's own language (navy band with aurora, gold accents).
 */

export const fileUrl = (slug: string, eventId: string, fileId: string) => `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${fileId}`;

const tehranDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
/** one piece of a Jalali date in Tehran time (day, month name, weekday, …) */
const jalali = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: "Asia/Tehran", ...o }).format(d);
/** whole days from Tehran "today" to a YYYY-MM-DD day */
const daysUntil = (day: string, today: string) => Math.round((Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) - Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10))) / 86_400_000);

/** "now", refreshed every half minute (countdowns, upcoming marks) */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

// ─── hero ──────────────────────────────────────────────────────────────────

export function Hero({ e, slug, image, title, subtitle, countdown = true, cta, first = true, bleed = true, next = "none" }: { e: EventDetail; slug: string; image: string | null; title?: string; subtitle?: string; countdown?: boolean; cta: ReactNode; first?: boolean; /** false: inside a box (the panel preview) */ bleed?: boolean; /** background of the row below, so the curve flows into it */ next?: RowBackground }) {
  const st = EVENT_STATUS[e.status];
  return (
    // full-bleed band under the site header (negative margins: direction-free and sticky-safe); the
    // site layout clips the scrollbar-width overflow
    <section aria-labelledby="event-title" className={`hero-band relative isolate overflow-hidden text-white ${bleed ? "mx-[calc(50%-50vw)]" : "rounded-2xl"} ${first && bleed ? "-mt-12" : ""}`}>
      <HeroBackdrop />
      {/* keeps the text side dark enough for white type whatever the aurora drifts behind it */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-l from-[#050f29]/90 via-[#050f29]/55 to-[#050f29]/10" />
      <div aria-hidden className="absolute -bottom-40 start-1/3 -z-10 size-[30rem] rounded-full bg-gold-bright/10 blur-3xl" />
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-10 pb-28 sm:px-6 sm:pb-32 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14 lg:px-8 lg:pt-14 lg:pb-32">
        <div className="enter flex min-w-0 flex-col gap-7">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Link href={`/${slug}/events`} className="inline-flex items-center gap-1.5 text-white/65 transition-colors hover:text-white">
              <ArrowRight aria-hidden className="size-4" />
              همه رویدادها
            </Link>
            <span aria-hidden className="h-4 w-px bg-white/20" />
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${HERO_PILL[st.tone]}`}>
              <span aria-hidden className="size-1.5 rounded-full bg-current" />
              {st.label}
            </span>
            {e.category && <span className="text-white/65">{e.category}</span>}
          </div>
          <div>
            {subtitle && (
              <p className="mb-4 inline-flex items-center gap-3 text-sm font-bold text-gold-bright sm:text-base">
                <span aria-hidden className="h-px w-8 bg-gold-bright/70" />
                {subtitle}
              </p>
            )}
            <h1 id="event-title" className="text-4xl leading-[1.3] font-black tracking-tight text-balance sm:text-5xl lg:text-[3.6rem] lg:leading-[1.22]">
              {title?.trim() || e.title}
            </h1>
            {(e.organizer || e.host) && (
              <p className="mt-4 text-base text-white/70">
                {e.organizer ? `برگزارکننده: ${e.organizer}` : null}
                {e.organizer && e.host ? " · " : null}
                {e.host ? `میزبان: ${e.host.nameFa}` : null}
              </p>
            )}
          </div>
          <ul className="flex flex-wrap gap-x-7 gap-y-3 text-[0.95rem] text-white/85" aria-label="خلاصه رویداد">
            <HeroMeta icon={CalendarDays}>{fmtDateTime(e.startsAt)}</HeroMeta>
            {e.location && <HeroMeta icon={MapPin}>{e.location}</HeroMeta>}
            {e.onlineUrl && <HeroMeta icon={Video}>برخط</HeroMeta>}
            <HeroMeta icon={Wallet}>{e.feeAmount ? fmtRial(e.feeAmount) : "رایگان"}</HeroMeta>
          </ul>
          <div className="flex flex-wrap items-center gap-3">{cta}</div>
          {countdown && <Countdown startsAt={e.startsAt} endsAt={e.endsAt} />}
        </div>

        {/* the picture in a frame with the date as a ticket; without a picture the ticket is the visual */}
        <div className="enter relative mx-auto w-full max-w-md lg:max-w-none">
          {image ? (
            <>
              <div aria-hidden className="absolute -inset-8 rounded-[3rem] bg-gradient-to-br from-[#2f6bff]/35 via-[#7b5cff]/25 to-gold-bright/25 blur-3xl" />
              <div className="relative rounded-[2.25rem] bg-white/[0.06] p-2.5 ring-1 ring-white/15 backdrop-blur">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image} alt="" className="aspect-[5/4] w-full rounded-[1.75rem] object-cover" />
              </div>
              <DateTicket e={e} className="absolute -end-3 bottom-6 w-36 -rotate-3 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.65)] sm:-end-8 lg:w-40" light />
            </>
          ) : (
            <DateTicket e={e} className="mx-auto w-full max-w-xs" />
          )}
        </div>
      </div>
      <HeroCurve className={CURVE[next]} />
    </section>
  );
}

/** the curve is filled with the colour of the row that follows (soft rows are muted/60 over the page) */
const CURVE: Record<RowBackground, string> = { none: "text-background", soft: "text-[color-mix(in_oklab,var(--muted)_60%,var(--background))]", brand: "text-background" };

function HeroMeta({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-2">
      <Icon aria-hidden className="size-[1.1rem] text-gold-bright" />
      <span className="tabular">{children}</span>
    </li>
  );
}

/** The start day as a ticket stub: weekday, a big day number, month and year, the hour. */
function DateTicket({ e, className = "", light = false }: { e: EventDetail; className?: string; light?: boolean }) {
  const d = new Date(e.startsAt);
  return (
    <div className={`relative overflow-hidden rounded-[1.75rem] text-center ${light ? "bg-white text-[#0b1f52]" : "bg-white/[0.07] text-white ring-1 ring-white/15 backdrop-blur"} ${className}`} aria-hidden>
      <p className={`px-4 pt-4 text-sm font-semibold ${light ? "text-[#0b1f52]/60" : "text-white/65"}`}>{jalali(d, { weekday: "long" })}</p>
      <p className={`tabular font-black leading-none ${light ? "py-1 text-6xl" : "py-3 text-8xl"}`}>{jalali(d, { day: "numeric" })}</p>
      <p className="px-4 pb-4 text-base font-bold">
        {jalali(d, { month: "long" })} {jalali(d, { year: "numeric" })}
      </p>
      <p className={`border-t border-dashed px-4 py-3 text-sm font-semibold tabular ${light ? "border-[#0b1f52]/15 bg-[#0b1f52]/[0.03]" : "border-white/15 bg-white/[0.04] text-gold-bright"}`}>ساعت {jalali(d, { hour: "2-digit", minute: "2-digit" })}</p>
    </div>
  );
}

/** Days / hours / minutes to the start; "in progress" during, nothing after. */
function Countdown({ startsAt, endsAt }: { startsAt: string; endsAt: string }) {
  const now = useNow();
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  if (now >= end) return null;
  if (now >= start)
    return (
      <p className="inline-flex w-fit items-center gap-2 rounded-full bg-emerald-400/15 px-4 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-300/30">
        <span aria-hidden className="size-2 rounded-full bg-emerald-300 motion-safe:animate-pulse" />
        در حال برگزاری
      </p>
    );
  const left = start - now;
  const parts = [
    { n: Math.floor(left / 86_400_000), label: "روز" },
    { n: Math.floor((left % 86_400_000) / 3_600_000), label: "ساعت" },
    { n: Math.floor((left % 3_600_000) / 60_000), label: "دقیقه" },
  ];
  return (
    <div className="flex w-fit items-center gap-5 rounded-2xl bg-white/[0.05] px-5 py-3 ring-1 ring-white/10" role="timer" aria-label={`تا آغاز رویداد ${parts.map((p) => `${toFaDigits(String(p.n))} ${p.label}`).join(" و ")}`}>
      <span className="text-sm leading-6 text-white/60">
        تا آغاز
        <br />
        رویداد
      </span>
      <div aria-hidden className="flex items-center gap-4">
        {parts.map((p, i) => (
          <span key={p.label} className="flex items-center gap-4">
            {i > 0 && <span className="h-8 w-px bg-white/15" />}
            <span className="flex flex-col items-center">
              <span className="tabular text-3xl leading-9 font-black">{toFaDigits(String(p.n).padStart(2, "0"))}</span>
              <span className="text-xs text-white/55">{p.label}</span>
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The title block when the organiser moved it into the side column (no hero then). */
export function CompactTitle({ e }: { e: EventDetail }) {
  return (
    <header className="flex flex-col gap-2 rounded-[2rem] bg-card p-7 ring-1 ring-border/60">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={EVENT_STATUS[e.status].tone}>{EVENT_STATUS[e.status].label}</Badge>
        {e.category && <span className="text-sm text-muted-foreground">{e.category}</span>}
      </div>
      <h1 className="text-2xl leading-[1.6] font-black">{e.title}</h1>
      {e.organizer && <p className="text-muted-foreground">برگزارکننده: {e.organizer}</p>}
    </header>
  );
}

// ─── in-page navigation ────────────────────────────────────────────────────

/** Sticky tabs to the page's sections; the one in view is underlined. */
export function SectionNav({ items, onHero = true }: { items: { id: string; label: string }[]; /** false: the page has no hero to ride on */ onHero?: boolean }) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    // the section whose top last passed under the bar; sections in the sticky side column are
    // always in view, so they only count when nothing in the main flow has been reached yet
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        let hit: string | null = null;
        let last: string | null = null;
        for (const i of items) {
          const el = document.getElementById(i.id);
          if (!el || el.closest(".lg\\:sticky")) continue;
          last = i.id;
          if (el.getBoundingClientRect().top <= 170) hit = i.id;
        }
        // at the very end the last sections cannot scroll up to the bar: the last one is current
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) hit = last ?? hit;
        setActive(hit ?? items[0]?.id ?? null);
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [items]);
  if (items.length < 3) return null;
  return (
    // a floating glass pill: it rides on the hero's curve, then stays just under the site header
    <nav aria-label="بخش‌های این صفحه" className={`pointer-events-none sticky top-[4.75rem] z-30 flex justify-center px-4 ${onHero ? "-mt-12 -mb-1" : "mb-2"}`}>
      <ul className="pointer-events-auto flex max-w-full gap-1 overflow-x-auto rounded-full bg-card/85 p-1.5 shadow-[0_18px_40px_-20px_rgb(15_23_42/0.45)] ring-1 ring-border/70 backdrop-blur-xl [scrollbar-width:none]">
        {items.map((i) => (
          <li key={i.id} className="shrink-0">
            <a
              href={`#${i.id}`}
              aria-current={active === i.id ? "true" : undefined}
              className="inline-flex h-10 items-center rounded-full px-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary aria-[current=true]:bg-gradient-to-l aria-[current=true]:from-primary aria-[current=true]:to-[#5b4bdb] aria-[current=true]:font-bold aria-[current=true]:text-white aria-[current=true]:shadow-[0_8px_18px_-8px] aria-[current=true]:shadow-primary"
            >
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ─── page rows ─────────────────────────────────────────────────────────────

const GRID: Record<RowLayout, string> = {
  "1": "",
  "1-1": "lg:grid-cols-2",
  "2-1": "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]",
  "1-2": "lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
  "1-1-1": "md:grid-cols-3",
  "1-2-1": "lg:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)_minmax(0,1fr)]",
};
const BG: Record<RowBackground, string> = {
  none: "py-8 sm:py-10",
  soft: "bg-muted/60 py-14 sm:py-20",
  brand: "hero-band py-14 text-white sm:py-20 [&_section]:text-foreground",
};

/** edge to edge: no side padding, and banners lose their rounded corners */
export const FULL_BLEED = "[&_[data-banner]]:rounded-none [&_[data-slider]]:rounded-none";

/** One organiser row: a full-width band with its columns laid out inside the page width. */
export function Band({ layout, background = "none", width = "contained", flush = false, children }: { layout: RowLayout; background?: RowBackground; width?: "contained" | "full"; /** full width and only banners: no padding at all */ flush?: boolean; children: ReactNode }) {
  const edge = width === "full" && flush;
  return (
    // a full-width row without a background of its own sits flush: no padding around it at all
    <div className={`relative isolate mx-[calc(50%-50vw)] ${edge && background === "none" ? "" : BG[background]}`}>
      {background === "brand" && <HeroBackdrop />}
      <div className={`relative mx-auto grid w-full items-start gap-8 lg:gap-10 ${edge ? FULL_BLEED : width === "full" ? "px-4 sm:px-6 lg:px-10" : "max-w-6xl px-4 sm:px-6 lg:px-8"} ${GRID[layout]}`}>{children}</div>
    </div>
  );
}

// ─── shared section frame ──────────────────────────────────────────────────

/** The organiser's style for the section being drawn (panel → section → «ظاهر و متن»). */
type Look = { title?: string; eyebrow?: string; intro?: string; align?: SectionAlign; variant?: SectionVariant; /** the page already carries this heading (the section's own page) */ bare?: boolean; /** the row runs edge to edge: the block loses its frame and fills the band */ flush?: boolean };
const LookContext = createContext<Look>({});

/** Wraps one placed section: hands its style to the frame, or draws the heading itself for blocks without one. */
export function Framed({ id, s, shell, bare, flush, children }: { id: string; s: EventPageSection; shell: boolean; /** the heading is already on the page above: draw only the content */ bare?: boolean; /** the row runs edge to edge (a full-width banner or slider row) */ flush?: boolean; children: ReactNode }) {
  const look: Look = { bare: bare || flush, flush, title: s.type === "header" || s.type === "cover" || s.type === "details" || s.type === "description" || s.type === "registration" ? s.title : undefined, eyebrow: s.eyebrow, intro: s.intro, align: s.align, variant: flush ? "plain" : s.variant };
  return (
    <div id={id} className="@container min-w-0 scroll-mt-36">
      {shell ? (
        <LookContext.Provider value={look}>{children}</LookContext.Provider>
      ) : (
        <>
          <Heading look={look} />
          {children}
        </>
      )}
    </div>
  );
}

/** eyebrow, heading and intro above a block; nothing when the organiser set none */
function Heading({ look, fallback, eyebrow: defaultEyebrow, headingId }: { look: Look; fallback?: string; eyebrow?: string; headingId?: string }) {
  const title = look.title?.trim() || fallback;
  const eyebrow = look.eyebrow?.trim() || defaultEyebrow;
  if (look.bare || (!title && !eyebrow && !look.intro)) return null;
  const center = look.align === "center";
  return (
    <header className={`mb-5 flex flex-col gap-2.5 @md:mb-8 @md:gap-3 ${center ? "items-center text-center" : ""}`}>
      {eyebrow && (
        <p className="inline-flex items-center gap-2.5 text-sm font-bold text-primary [.hero-band_&]:text-gold-bright">
          <span aria-hidden className="h-0.5 w-6 rounded-full bg-gold-bright" />
          {eyebrow}
        </p>
      )}
      {title && (
        <h2 id={headingId} className="text-xl leading-[1.45] font-black tracking-tight text-balance @md:text-2xl @2xl:text-[2rem] @2xl:leading-[1.4]">
          {title}
        </h2>
      )}
      {look.intro && <p className="max-w-2xl text-[1.02rem] leading-8 text-muted-foreground [.hero-band_&]:text-white/75">{look.intro}</p>}
    </header>
  );
}

export function Shell({ title, eyebrow, children, className = "" }: { title?: string; /** shown above the heading unless the organiser wrote their own */ eyebrow?: string; children: ReactNode; className?: string }) {
  const headingId = useId();
  const look = useContext(LookContext);
  const named = !!(look.title?.trim() || title);
  const frame = look.variant === "plain" ? "text-inherit!" : "rounded-[1.5rem] bg-card p-5 ring-1 ring-border/60 shadow-[0_1px_0_rgb(15_23_42/0.03),0_30px_60px_-48px_rgb(15_23_42/0.45)] @md:rounded-[2rem] @md:p-7 @2xl:p-9";
  return (
    <section aria-labelledby={named ? headingId : undefined} className={`@container ${frame} ${className}`}>
      <Heading look={look} fallback={title} eyebrow={eyebrow} headingId={headingId} />
      {children}
    </section>
  );
}

/**
 * How many items a data-heavy section shows on the event page before «نمایش همه»;
 * the section's own page shows them all.
 */
export const SECTION_CAP = { announcements: 6, announcementsFeed: 4, dates: 6, people: 8, peopleCompact: 12, sponsors: 10, downloads: 6, links: 10 } as const;

/**
 * «نمایش همه» under a section whose list was cut short on the event page: the rest of the
 * items live on the section's own page, so a long archive never buries the rest of the page.
 */
export function More({ href, total, noun = "مورد" }: { href: string; total: number; /** what is being counted: «اطلاعیه»، «سخنران»… */ noun?: string }) {
  return (
    <div className="mt-6 flex justify-center">
      <Link
        href={href}
        className="group inline-flex h-11 items-center gap-2 rounded-full bg-muted/70 px-5 text-sm font-bold ring-1 ring-border/70 transition-colors hover:bg-primary hover:text-on-primary hover:ring-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        نمایش همه‌ی {toFaDigits(String(total))} {noun}
        <ArrowLeft aria-hidden className="size-4 transition-transform group-hover:-translate-x-0.5 motion-reduce:transform-none" />
      </Link>
    </div>
  );
}

/** The first `max` items, and the «نمایش همه» link when the rest were left out. */
function cut<T>(items: T[], max: number | undefined, href: string | undefined, noun: string) {
  const shown = max && items.length > max ? items.slice(0, max) : items;
  return { shown, more: href && shown.length < items.length ? <More href={href} total={items.length} noun={noun} /> : null };
}

// ─── built-in blocks ───────────────────────────────────────────────────────

/** The event's facts as one spec bar: hairline-separated cells that wrap cleanly at any width. */
export function Facts({ e }: { e: EventDetail }) {
  const pct = e.capacity ? Math.min(100, Math.round((e.taken / e.capacity) * 100)) : null;
  const start = new Date(e.startsAt);
  const end = new Date(e.endsAt);
  const time = (d: Date) => jalali(d, { hour: "2-digit", minute: "2-digit" });
  // assembled by hand: the browser's own order for a Persian long date is not the natural one
  const longDay = (d: Date) => `${jalali(d, { weekday: "long" })} ${jalali(d, { day: "numeric" })} ${jalali(d, { month: "long" })} ${jalali(d, { year: "numeric" })}`;
  const sameDay = tehranDay(start) === tehranDay(end);
  return (
    <dl data-guide="event-info" className="grid grid-cols-1 gap-px overflow-hidden rounded-[2rem] bg-border/60 shadow-[0_30px_60px_-48px_rgb(15_23_42/0.45)] ring-1 ring-border/60 @md:grid-cols-2 @md:@max-3xl:[&>div:last-child:nth-child(odd)]:col-span-2 @3xl:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
      <Fact icon={CalendarDays} tone="from-blue-500/15 to-indigo-500/15 text-primary" label="زمان برگزاری" note={sameDay ? `ساعت ${time(start)} تا ${time(end)}` : `تا ${longDay(end)}، ساعت ${time(end)}`}>
        {longDay(start)}
      </Fact>
      {e.location && (
        <Fact icon={MapPin} tone="from-rose-500/15 to-orange-500/15 text-rose-600 dark:text-rose-300" label="مکان">
          {e.location}
        </Fact>
      )}
      {e.onlineUrl && (
        <Fact icon={Video} tone="from-violet-500/15 to-fuchsia-500/15 text-violet-600 dark:text-violet-300" label="شرکت برخط" note={e.onlineUrl === "registered-only" ? "پیوند ورود پس از ثبت‌نام نمایش داده می‌شود" : undefined}>
          {e.onlineUrl === "registered-only" ? (
            "آنلاین برگزار می‌شود"
          ) : (
            <a href={e.onlineUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline">
              ورود به جلسه‌ی برخط
              <ExternalLink aria-hidden className="size-4" />
            </a>
          )}
        </Fact>
      )}
      {e.capacity && (
        <Fact icon={Users} tone="from-emerald-500/15 to-teal-500/15 text-emerald-600 dark:text-emerald-300" label="ظرفیت" note={`${fmtNum(Math.max(0, e.capacity - e.taken))} جای خالی`}>
          {fmtNum(e.taken)} از {fmtNum(e.capacity)} نفر
          <span aria-hidden className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-gradient-to-l from-primary to-gold-bright" style={{ width: `${pct}%` }} />
          </span>
        </Fact>
      )}
      <Fact icon={Wallet} tone="from-amber-500/20 to-yellow-500/15 text-amber-600 dark:text-amber-300" label="هزینه‌ی شرکت" note={e.feeAmount ? "پرداخت برخط هنگام ثبت‌نام" : "ثبت‌نام بدون هزینه است"}>
        {e.feeAmount ? fmtRial(e.feeAmount) : "رایگان"}
      </Fact>
      {e.registrationDeadline && (
        <Fact icon={Clock} tone="from-sky-500/15 to-cyan-500/15 text-sky-600 dark:text-sky-300" label="مهلت ثبت‌نام" note={`ساعت ${time(new Date(e.registrationDeadline))}`}>
          {longDay(new Date(e.registrationDeadline))}
        </Fact>
      )}
    </dl>
  );
}

function Fact({ icon: Icon, tone, label, note, children }: { icon: LucideIcon; tone: string; label: string; note?: string; children: ReactNode }) {
  return (
    <div className="group flex gap-4 bg-card p-5 transition-colors hover:bg-muted/30 @md:p-6">
      <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${tone} transition-transform duration-300 group-hover:-translate-y-0.5 motion-reduce:transform-none`}>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
        <dd className="mt-1 text-[1.02rem] leading-7 font-black tabular">{children}</dd>
        {note && <dd className="mt-0.5 text-xs leading-6 text-muted-foreground tabular">{note}</dd>}
      </div>
    </div>
  );
}

// ─── organiser's sections ──────────────────────────────────────────────────

export function Banner({ s, slug, eventId }: { s: BannerPageSection; slug: string; eventId: string }) {
  const src = s.fileId ? fileUrl(slug, eventId, s.fileId) : null;
  if (!src && !s.subtitle) return null;
  if (s.size === "auto" && src) {
    // the picture whole, at its own proportions: posters and sidebar banners
    const img = (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={s.subtitle ?? ""} loading="lazy" className="block h-auto w-full" />
    );
    return (
      <figure className="overflow-hidden rounded-[1.5rem] ring-1 ring-border/60 shadow-[0_24px_50px_-36px_rgb(15_23_42/0.5)]">
        {s.link ? (
          <a href={s.link} target="_blank" rel="noopener" className="group block focus-visible:outline-2 focus-visible:outline-primary">
            <span className="block transition-transform duration-500 group-hover:scale-[1.02] motion-reduce:transform-none">{img}</span>
          </a>
        ) : (
          img
        )}
        {s.subtitle && <figcaption className="bg-card px-4 py-3 text-sm leading-7 font-semibold">{s.subtitle}</figcaption>}
      </figure>
    );
  }
  const strip = (
    <section data-banner className={`hero-band relative isolate overflow-hidden rounded-[2rem] ${s.size === "short" ? "aspect-[4/1] min-h-32" : "aspect-[16/6] min-h-52"}`}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={s.subtitle ?? ""} className="absolute inset-0 -z-10 size-full object-cover" />
      )}
      {s.subtitle && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-7 pt-16 pb-7 sm:px-10 sm:pb-9">
          <p className="max-w-3xl text-xl leading-9 font-black text-white text-balance sm:text-3xl sm:leading-[1.5]">{s.subtitle}</p>
        </div>
      )}
    </section>
  );
  return s.link ? (
    <a href={s.link} target="_blank" rel="noopener" className="block rounded-[2rem] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
      {strip}
    </a>
  ) : (
    strip
  );
}

/** A side menu of links: the classic conference-site quick access list. */
export function Links({ s, max, moreHref, columns = 1 }: { s: LinksPageSection; /** show at most this many links, the rest behind «نمایش همه» */ max?: number; moreHref?: string; /** two columns on a page of its own, where the list is the whole page */ columns?: 1 | 2 }) {
  const { shown, more } = cut(s.items, max, moreHref, "پیوند");
  if (!shown.length) return null;
  return (
    <Shell title={s.title?.trim() || "دسترسی سریع"} eyebrow="پیوندها">
      <ul className={columns === 2 ? "-mx-2 grid @3xl:grid-cols-2 @3xl:gap-x-6" : "-mx-2 flex flex-col"}>
        {shown.map((l, i) => (
          <li key={i} className="border-b border-border/60 last:border-0">
            <a href={l.url} target={/^https?:/.test(l.url) ? "_blank" : undefined} rel="noopener" className="group flex items-center gap-3 rounded-xl px-2 py-3 font-semibold transition-colors hover:bg-primary/[0.06] hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-gold-bright" />
              <span className="min-w-0 flex-1 leading-7">{l.label}</span>
              <ArrowLeft aria-hidden className="size-4 text-muted-foreground transition-transform group-hover:-translate-x-1 group-hover:text-primary rtl:group-hover:-translate-x-1" />
            </a>
          </li>
        ))}
      </ul>
      {more}
    </Shell>
  );
}

/**
 * Key dates as a progress timeline: a rail filled up to today, a node per date (done, next, ahead),
 * the day set large. Wide columns lay it across; narrow ones run it down the side.
 */
export function KeyDates({ s, max, moreHref }: { s: DatesPageSection; /** show at most this many rows, the rest behind «نمایش همه» */ max?: number; moreHref?: string }) {
  const now = useNow();
  // a row being edited in the panel can still be without a date: skip it instead of crashing on Invalid Date
  const all = s.rows.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date));
  const { shown: rows, more } = cut(all, max, moreHref, "تاریخ");
  if (!rows.length) return null;
  const today = tehranDay(new Date(now));
  const next = rows.findIndex((r) => r.date >= today);
  const items = rows.map((r, i) => {
    const d = new Date(`${r.date}T12:00:00Z`);
    const state: "done" | "next" | "ahead" = r.date < today ? "done" : i === next ? "next" : "ahead";
    return { ...r, i, state, day: jalali(d, { day: "numeric" }), month: jalali(d, { month: "long" }), left: state === "next" ? daysUntil(r.date, today) : 0 };
  });
  const last = items.length - 1;
  const node = (state: "done" | "next" | "ahead") =>
    state === "done" ? (
      <span className="relative grid size-8 place-items-center rounded-full bg-primary text-on-primary shadow-[0_8px_18px_-8px] shadow-primary">
        <Check className="size-4" strokeWidth={3} />
      </span>
    ) : state === "next" ? (
      <span className="relative grid size-10 place-items-center">
        <span className="absolute inset-0 rounded-full bg-primary/25 motion-safe:animate-ping" />
        <span className="relative grid size-10 place-items-center rounded-full bg-card ring-4 ring-primary/30">
          <span className="size-4 rounded-full bg-gradient-to-br from-primary to-[#7b5cff]" />
        </span>
      </span>
    ) : (
      <span className="relative size-8 rounded-full border-[3px] border-border bg-card" />
    );
  const badges = (r: (typeof items)[number]) => (
    <>
      {r.note && <Badge tone="warning">{r.note}</Badge>}
      {r.state === "done" && <span className="sr-only">(گذشته)</span>}
    </>
  );
  const countdown = (r: (typeof items)[number]) =>
    r.state === "next" && (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-l from-primary to-[#7b5cff] px-3 py-1 text-xs font-bold text-white shadow-[0_10px_20px_-10px] shadow-primary">
        <Clock aria-hidden className="size-3.5" />
        {r.left === 0 ? "امروز" : `${toFaDigits(String(r.left))} روز مانده`}
      </span>
    );
  return (
    <Shell title={s.title?.trim() || "تاریخ‌های مهم"} eyebrow="برنامه‌ی زمانی">
      {/* across: wide columns */}
      <ol className="hidden auto-cols-fr grid-flow-col @3xl:grid">
        {items.map((r) => {
          const filled = r.state === "done";
          return (
            <li key={r.i} className={`relative flex flex-col items-center pb-2 text-center [&>p]:px-3 ${r.state === "next" ? "rounded-[1.75rem] bg-gradient-to-b from-primary/[0.08] via-primary/[0.03] to-transparent" : ""}`}>
              <time dateTime={r.date} className="flex flex-col items-center pt-5 leading-none">
                <span className={`tabular text-4xl font-black ${r.state === "next" ? "bg-gradient-to-l from-primary to-[#7b5cff] bg-clip-text text-transparent" : r.state === "done" ? "text-muted-foreground" : ""}`}>{r.day}</span>
                <span className="mt-2 text-sm font-semibold text-muted-foreground">{r.month}</span>
              </time>
              {/* rail: each step draws its share, filled where the timeline has already passed */}
              <div className="relative my-5 flex h-10 w-full items-center justify-center">
                {r.i > 0 && <span aria-hidden className={`absolute start-0 end-1/2 h-1 rounded-full ${filled || r.state === "next" ? "bg-primary" : "bg-border"}`} />}
                {r.i < last && <span aria-hidden className={`absolute start-1/2 end-0 h-1 rounded-full ${filled && items[r.i + 1]!.state !== "ahead" ? "bg-primary" : filled ? "bg-gradient-to-l from-border to-primary" : "bg-border"}`} />}
                {node(r.state)}
              </div>
              <p className={`leading-7 font-bold text-balance ${r.state === "next" ? "text-primary" : r.state === "done" ? "text-muted-foreground" : ""}`}>{r.label}</p>
              <p className="mt-1 text-xs text-muted-foreground tabular">{fmtDate(`${r.date}T12:00:00Z`)}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {countdown(r)}
                {badges(r)}
              </div>
            </li>
          );
        })}
      </ol>

      {/* down the side: narrow columns and phones */}
      <ol className="flex flex-col @3xl:hidden">
        {items.map((r) => (
          <li key={r.i} className="relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4">
            <div className="relative flex justify-center">
              {r.i < last && <span aria-hidden className={`absolute top-8 bottom-0 w-1 rounded-full ${r.state === "done" ? "bg-primary" : "bg-border"}`} />}
              <span className="relative mt-0.5">{node(r.state)}</span>
            </div>
            <div className={`min-w-0 pb-7 ${r.state === "next" ? "-me-2 rounded-2xl bg-primary/[0.06] p-3 ring-1 ring-primary/15" : ""} ${r.i === last ? "pb-0" : ""}`}>
              <time dateTime={r.date} className="flex items-baseline gap-2 leading-none">
                <span className={`tabular text-2xl font-black ${r.state === "next" ? "text-primary" : r.state === "done" ? "text-muted-foreground" : ""}`}>{r.day}</span>
                <span className="text-sm font-semibold text-muted-foreground">{r.month}</span>
              </time>
              <p className={`mt-2 leading-7 font-bold ${r.state === "done" ? "text-muted-foreground" : ""}`}>{r.label}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {countdown(r)}
                {badges(r)}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {more}
    </Shell>
  );
}

/** Speakers as portrait cards; without a photo, initials on the brand gradient. */
export function People({ s, slug, eventId, max, moreHref }: { s: PeoplePageSection; slug: string; eventId: string; /** show at most this many people, the rest behind «نمایش همه» */ max?: number; moreHref?: string }) {
  const center = useContext(LookContext).align === "center";
  const { shown: items, more } = cut(s.items, max, moreHref, "نفر");
  if (!s.items.length) return null;
  if (s.style === "compact") return <PeopleCompact s={s} slug={slug} eventId={eventId} center={center} items={items} more={more} />;
  return (
    <Shell title={s.title?.trim() || "سخنرانان"} eyebrow="چهره‌های همایش">
      <ul className={`flex flex-wrap gap-x-5 gap-y-8 [&>li]:w-[calc(50%-0.625rem)] @xl:[&>li]:w-[calc(33.333%-0.84rem)] @4xl:[&>li]:w-[calc(25%-0.94rem)] ${center ? "justify-center" : ""}`}>
        {items.map((p, i) => {
          const initials = p.name
            .replace(/^(دکتر|مهندس|استاد|پروفسور)\s+/, "")
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join("‌");
          const body = (
            <span className="relative block aspect-[4/5] overflow-hidden rounded-[1.75rem] bg-[#0b1f52] shadow-[0_30px_60px_-40px_rgb(15_23_42/0.7)] ring-1 ring-border/60">
              {p.fileId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fileUrl(slug, eventId, p.fileId)} alt="" loading="lazy" className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06] motion-reduce:transform-none" />
              ) : (
                // no photo: a designed placeholder in the brand band's look, initials in a ring
                <span aria-hidden className="hero-band absolute inset-0 grid place-items-center pb-20">
                  <span className="grid-lines absolute inset-0 opacity-60" />
                  <span className="aurora aurora-2 -end-10 -top-10 size-48 opacity-70" />
                  <span className="relative grid size-24 place-items-center rounded-full bg-white/10 text-3xl font-black text-white ring-1 ring-white/25 backdrop-blur">{initials}</span>
                </span>
              )}
              {/* the name reads on the picture whatever its colours */}
              <span aria-hidden className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#050f29]/95 via-[#050f29]/45 to-transparent transition-opacity duration-500 group-hover:opacity-100 [@media(hover:hover)]:opacity-90" />
              <span className={`absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-5 text-white ${center ? "items-center text-center" : ""}`}>
                {p.role && <span className="w-fit rounded-full bg-gold-bright/90 px-2.5 py-0.5 text-[0.72rem] leading-5 font-bold text-[#1a1440]">{p.role}</span>}
                <span className="text-lg leading-8 font-black text-balance @4xl:text-xl">{p.name}</span>
              </span>
              {p.link && (
                <span aria-hidden className="absolute top-4 end-4 grid size-9 place-items-center rounded-full bg-white/15 text-white ring-1 ring-white/25 backdrop-blur transition-colors group-hover:bg-white group-hover:text-[#0b1f52]">
                  <ExternalLink className="size-4" />
                </span>
              )}
            </span>
          );
          return (
            <li key={i}>
              {p.link ? (
                <a href={p.link} target="_blank" rel="noopener noreferrer" aria-label={p.role ? `${p.name}، ${p.role}` : p.name} className="group block rounded-[1.75rem] transition-transform duration-500 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary motion-reduce:transform-none">
                  {body}
                </a>
              ) : (
                <div className="group transition-transform duration-500 hover:-translate-y-1 motion-reduce:transform-none">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {more}
    </Shell>
  );
}

/** Small round photos in a row: a committee, the secretaries. */
function PeopleCompact({ s, slug, eventId, center, items, more }: { s: PeoplePageSection; slug: string; eventId: string; center: boolean; items: PeoplePageSection["items"]; more: ReactNode }) {
  return (
    <Shell title={s.title?.trim() || "ارکان همایش"} eyebrow="چهره‌های همایش">
      <ul className={`flex flex-wrap gap-x-6 gap-y-5 ${center ? "justify-center" : ""}`}>
        {items.map((p, i) => {
          const body = (
            <>
              <span className="mx-auto block size-24 overflow-hidden rounded-full bg-gradient-to-br from-[#0b2a6f] to-[#7b5cff] ring-4 ring-card shadow-[0_14px_30px_-18px_rgb(15_23_42/0.6)] transition-transform duration-300 group-hover:-translate-y-1 motion-reduce:transform-none">
                {p.fileId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fileUrl(slug, eventId, p.fileId)} alt="" loading="lazy" className="size-full object-cover" />
                ) : (
                  <span aria-hidden className="grid size-full place-items-center text-xl font-black text-white">
                    {p.name.replace(/^(دکتر|مهندس|استاد|پروفسور)\s+/, "").slice(0, 1)}
                  </span>
                )}
              </span>
              <span className="mt-3 block text-sm leading-6 font-bold">{p.name}</span>
              {p.role && <span className="block text-xs leading-5 text-muted-foreground">{p.role}</span>}
            </>
          );
          return (
            <li key={i} className="w-28 text-center">
              {p.link ? (
                <a href={p.link} target="_blank" rel="noopener noreferrer" className="group block rounded-2xl focus-visible:outline-2 focus-visible:outline-primary">
                  {body}
                </a>
              ) : (
                <div className="group">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {more}
    </Shell>
  );
}

/** Logo wall; on hover-capable screens logos come into colour under the pointer. */
export function Sponsors({ s, slug, eventId, max, moreHref }: { s: SponsorsPageSection; slug: string; eventId: string; /** show at most this many logos, the rest behind «نمایش همه» */ max?: number; moreHref?: string }) {
  const center = useContext(LookContext).align === "center";
  const { shown: items, more } = cut(s.items, max, moreHref, "حامی");
  if (!s.items.length) return null;
  return (
    <Shell title={s.title?.trim() || "حامیان و نمایه‌ها"} eyebrow="همراهان ما">
      <ul className={`flex flex-wrap gap-4 [&>li]:w-[calc(50%-0.5rem)] @xl:[&>li]:w-52 @4xl:[&>li]:w-60 ${center ? "justify-center" : ""}`}>
        {items.map((p, i) => {
          const body = p.fileId ? (
            // logos sit on white so they keep their colours in dark mode too
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={fileUrl(slug, eventId, p.fileId)}
              alt={p.name}
              title={p.name}
              loading="lazy"
              className="max-h-full max-w-full object-contain transition duration-300 [@media(hover:hover)]:opacity-70 [@media(hover:hover)]:grayscale group-hover:opacity-100 group-hover:grayscale-0 group-focus-visible:opacity-100 group-focus-visible:grayscale-0"
            />
          ) : (
            <span className="text-center text-sm leading-6 font-bold text-slate-700">{p.name}</span>
          );
          const box = "group flex h-28 items-center justify-center rounded-2xl bg-white p-5 @4xl:h-32 @4xl:p-7 ring-1 ring-slate-900/[0.07] transition duration-300";
          return (
            <li key={i}>
              {p.link ? (
                <a href={p.link} target="_blank" rel="noopener noreferrer" aria-label={p.name} className={`${box} hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-24px_rgb(15_23_42/0.45)] focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transform-none`}>
                  {body}
                </a>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {more}
    </Shell>
  );
}

const FILE_KIND: Record<string, { label: string; cls: string }> = {
  "application/pdf": { label: "PDF", cls: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { label: "Word", cls: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { label: "Excel", cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  "image/png": { label: "تصویر", cls: "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
  "image/jpeg": { label: "تصویر", cls: "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
};

export function Downloads({ s, slug, eventId, files, max, moreHref, columns = 1 }: { s: DownloadsPageSection; slug: string; eventId: string; files: Record<string, { mimeType: string; sizeBytes: number }>; /** show at most this many files, the rest behind «نمایش همه» */ max?: number; moreHref?: string; /** 2: side by side where there is room (the section's own page) */ columns?: 1 | 2 }) {
  const { shown: items, more } = cut(s.items, max, moreHref, "فایل");
  if (!s.items.length) return null;
  return (
    <Shell title={s.title?.trim() || "فایل‌ها"} eyebrow="منابع">
      <ul className={columns === 2 ? "grid gap-2 @3xl:grid-cols-2" : "flex flex-col gap-2"}>
        {items.map((d, i) => {
          const m = files[d.fileId];
          const kind = (m && FILE_KIND[m.mimeType]) ?? { label: "فایل", cls: "bg-muted text-muted-foreground" };
          return (
            <li key={i}>
              <a
                href={`${fileUrl(slug, eventId, d.fileId)}?download=1`}
                download
                className="group flex items-center gap-4 rounded-2xl bg-muted/50 p-3 pe-4 transition-colors hover:bg-primary/[0.06] focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span aria-hidden className={`hidden size-12 shrink-0 place-items-center rounded-xl text-xs font-black @xs:grid ${kind.cls}`}>
                  {kind.label === "تصویر" ? <FileText className="size-5" /> : kind.label}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block leading-7 font-bold">{d.name}</span>
                  <span className="block text-xs text-muted-foreground">{[kind.label, m ? fmtBytes(m.sizeBytes) : null, d.note].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-primary ring-1 ring-border/70 transition-colors group-hover:bg-primary group-hover:text-on-primary group-hover:ring-primary">
                  <Download aria-hidden className="size-4" />
                  <span className="sr-only">دانلود</span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      {more}
    </Shell>
  );
}

/** The first announcement is featured (with its poster); the rest follow as a dated list. */
export function Announcements({ s, slug, eventId, max, moreHref }: { s: AnnouncementsPageSection; slug: string; eventId: string; /** show at most this many announcements, the rest behind «نمایش همه» */ max?: number; moreHref?: string }) {
  const [weekAgo] = useState(() => tehranDay(new Date(Date.now() - 7 * 86_400_000)));
  const { shown: items, more } = cut(s.items, max, moreHref, "اطلاعیه");
  if (!s.items.length) return null;
  const tile = (date: string, big = false) => {
    const d = new Date(`${date}T12:00:00Z`);
    return (
      <time dateTime={date} className={`flex shrink-0 flex-col items-center justify-center rounded-2xl bg-card leading-none shadow-[0_10px_24px_-18px_rgb(15_23_42/0.6)] ring-1 ring-border/70 ${big ? "size-16" : "size-14"}`}>
        <span className={`tabular font-black ${big ? "text-2xl" : "text-xl"}`}>{jalali(d, { day: "numeric" })}</span>
        <span className="mt-1 text-[0.7rem] font-semibold text-muted-foreground">{jalali(d, { month: "long" })}</span>
      </time>
    );
  };
  const fresh = (date: string) =>
    date >= weekAgo && (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
        <span aria-hidden className="relative flex size-2">
          <span className="absolute inset-0 rounded-full bg-emerald-500 motion-safe:animate-ping" />
          <span className="relative size-2 rounded-full bg-emerald-500" />
        </span>
        تازه
      </span>
    );
  if (s.style === "feed")
    return (
      <Shell title={s.title?.trim() || "اخبار و اطلاعیه‌ها"} eyebrow="اخبار همایش">
        <ol className="flex flex-col gap-4">
          {items.map((a, i) => (
            <li key={i}>
              <article className="flex flex-col gap-4 rounded-[1.5rem] bg-muted/40 p-4 ring-1 ring-border/60 transition-colors hover:bg-muted/60 @lg:p-5 @2xl:p-6">
                <div className="flex items-start gap-4">
                  {tile(a.date)}
                  <div className="min-w-0 flex-1 pt-0.5">
                    <h3 className="flex flex-wrap items-center gap-2 text-lg leading-8 font-black text-balance @2xl:text-xl @2xl:leading-9">
                      {a.title}
                      {fresh(a.date)}
                    </h3>
                    {a.body && <p className="mt-1.5 leading-8 whitespace-pre-line text-muted-foreground">{a.body}</p>}
                  </div>
                </div>
                {a.fileId && (
                  <a href={fileUrl(slug, eventId, a.fileId)} target="_blank" rel="noopener" className="block overflow-hidden rounded-[1.25rem] bg-card ring-1 ring-border/60" aria-label={`پوستر «${a.title}» در اندازه‌ی کامل`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={fileUrl(slug, eventId, a.fileId)} alt="" loading="lazy" className="mx-auto block h-auto max-h-[42rem] w-auto max-w-full" />
                  </a>
                )}
              </article>
            </li>
          ))}
        </ol>
        {more}
      </Shell>
    );
  const [first, ...rest] = items;
  const posterHref = (fileId: string) => fileUrl(slug, eventId, fileId);
  return (
    <Shell title={s.title?.trim() || "اطلاعیه‌ها"} eyebrow="اخبار همایش">
      <article className={`relative grid gap-6 overflow-hidden rounded-[1.75rem] bg-gradient-to-l from-primary/[0.06] via-transparent to-gold-bright/[0.08] p-4 ring-1 ring-border/60 @lg:items-center @lg:p-5 ${first!.fileId ? "@lg:grid-cols-[13rem_minmax(0,1fr)] @3xl:grid-cols-[19rem_minmax(0,1fr)] @3xl:gap-9" : ""}`}>
        {first!.fileId && (
          <a href={posterHref(first!.fileId)} target="_blank" rel="noopener" aria-label={`پوستر «${first!.title}» در اندازه‌ی کامل`} className="group relative block aspect-[4/3] overflow-hidden rounded-[1.25rem] ring-1 ring-black/5 @lg:aspect-[4/5] @3xl:aspect-[4/3]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={posterHref(first!.fileId)} alt="" loading="lazy" className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transform-none" />
            <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
            <span aria-hidden className="absolute bottom-3 end-3 grid size-9 place-items-center rounded-full bg-white/90 text-[#0b1f52] opacity-0 shadow-lg transition-opacity duration-300 group-hover:opacity-100">
              <Maximize2 className="size-4" />
            </span>
          </a>
        )}
        <div className="flex min-w-0 flex-col gap-3 @lg:py-2">
          <div className="flex items-center gap-3">
            {tile(first!.date, true)}
            <div className="flex flex-col items-start gap-1.5">
              <span className="text-xs text-muted-foreground tabular">{fmtDate(`${first!.date}T12:00:00Z`)}</span>
              {fresh(first!.date)}
            </div>
          </div>
          <h3 className="text-xl leading-9 font-black text-balance @3xl:text-[1.75rem] @3xl:leading-[1.5]">{first!.title}</h3>
          {first!.body && <p className="max-w-xl leading-8 whitespace-pre-line text-muted-foreground @3xl:text-[1.05rem]">{first!.body}</p>}
          {first!.fileId && (
            <a href={posterHref(first!.fileId)} target="_blank" rel="noopener" className="mt-1 inline-flex w-fit items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary transition-transform hover:-translate-y-0.5 motion-reduce:transform-none">
              مشاهده‌ی پوستر
              <ArrowLeft aria-hidden className="size-4" />
            </a>
          )}
        </div>
      </article>
      {rest.length > 0 && (
        <ol className="mt-5 flex flex-col gap-2">
          {rest.map((a, i) => (
            <li key={i} className="flex items-start gap-4 rounded-2xl p-3 transition-colors hover:bg-muted/50">
              {tile(a.date)}
              <div className="min-w-0 flex-1 pt-1">
                <h3 className="flex flex-wrap items-center gap-2 leading-7 font-bold">
                  {a.title}
                  {fresh(a.date)}
                </h3>
                {a.body && <p className="mt-1 text-sm leading-7 whitespace-pre-line text-muted-foreground">{a.body}</p>}
              </div>
              {a.fileId && (
                <a href={posterHref(a.fileId)} target="_blank" rel="noopener" aria-label={`پوستر «${a.title}»`} className="block size-14 shrink-0 overflow-hidden rounded-xl ring-1 ring-border/60">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={posterHref(a.fileId)} alt="" loading="lazy" className="size-full object-cover" />
                </a>
              )}
            </li>
          ))}
        </ol>
      )}
      {more}
    </Shell>
  );
}


const RATIO: Record<NonNullable<SliderPageSection["ratio"]>, string> = { "21-9": "aspect-[21/9]", "16-9": "aspect-[16/9]", "4-3": "aspect-[4/3]" };

/**
 * A slider of pictures (poster, gallery, sponsors' banners): one slide at a time, moved by the
 * arrows, the dots, swipe or the arrow keys. It auto-advances only when the organiser asked for
 * it, stops on hover, focus and when the visitor prefers reduced motion, and always offers a
 * pause button (UX: auto-rotating content needs user control).
 */
export function Slider({ s, slug, eventId }: { s: SliderPageSection; slug: string; eventId: string }) {
  const look = useContext(LookContext);
  // a full-width slider row sits flush at the top of the page, with the section menu riding on it
  const edge = !!look.flush;
  const track = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [stopped, setStopped] = useState(false);
  const labelId = useId();
  const items = s.items;
  const count = items.length;
  const every = Math.min(30, Math.max(0, s.autoplay ?? 0));

  // the slide nearest the middle of the viewport is the current one (RTL-safe: measured, not computed)
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const mid = el.scrollLeft + el.clientWidth / 2;
        let best = 0;
        let near = Infinity;
        Array.from(el.children).forEach((c, i) => {
          const child = c as HTMLElement;
          const d = Math.abs(child.offsetLeft + child.clientWidth / 2 - mid);
          if (d < near) {
            near = d;
            best = i;
          }
        });
        setAt(best);
      });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", update);
    };
  }, [count]);

  const go = (i: number, smooth = true) => {
    const el = track.current;
    const child = el?.children[((i % count) + count) % count] as HTMLElement | undefined;
    if (!el || !child) return;
    el.scrollTo({ left: child.offsetLeft - (el.clientWidth - child.clientWidth) / 2, behavior: smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
  };

  useEffect(() => {
    if (!every || count < 2 || paused || stopped) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => go(at + 1), every * 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, count, every, paused, stopped]);

  if (!count) return null;
  const fit = s.fit ?? "cover";
  // the frame never outgrows the screen: a 21/9 box in a full-width row would otherwise be ~700px tall
  const cap = edge ? "max-h-[min(82svh,44rem)]" : "max-h-[min(72svh,34rem)]";
  const box = fit === "cover" ? `${RATIO[s.ratio ?? "16-9"]} ${cap} w-full` : "w-full";
  const arrow =
    "grid size-11 place-items-center rounded-full bg-black/35 text-white ring-1 ring-white/25 backdrop-blur-md transition hover:bg-black/60 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transform-none";
  return (
    <Shell title={s.title?.trim() || undefined} eyebrow="گالری">
      <div
        role="group"
        aria-roledescription="اسلایدر"
        aria-labelledby={labelId}
        className="relative"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
        onKeyDown={(e) => {
          // RTL: the right arrow goes to the previous slide
          if (e.key === "ArrowLeft") go(at + 1);
          else if (e.key === "ArrowRight") go(at - 1);
          else return;
          e.preventDefault();
        }}
      >
        <span id={labelId} className="sr-only">
          {s.title?.trim() || "تصاویر"} — {toFaDigits(String(count))} اسلاید
        </span>
        <ul ref={track} tabIndex={0} className={`flex snap-x snap-mandatory overflow-x-auto ${edge ? "" : "gap-4 rounded-[1.5rem] pb-2"} [-ms-overflow-style:none] [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary [&::-webkit-scrollbar]:hidden`}>
          {items.map((it, i) => {
            const picture = (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={fileUrl(slug, eventId, it.fileId)}
                alt={it.caption ?? ""}
                loading={i === 0 ? "eager" : "lazy"}
                className={fit === "cover" ? "block size-full object-cover" : `mx-auto block ${cap} w-auto max-w-full object-contain`}
              />
            );
            return (
              <li key={i} aria-roledescription="اسلاید" aria-label={`${toFaDigits(String(i + 1))} از ${toFaDigits(String(count))}`} aria-hidden={i !== at || undefined} className="w-full shrink-0 snap-center">
                <figure data-slider className={`relative isolate overflow-hidden bg-slate-950/90 ${edge ? "" : "rounded-[1.25rem] ring-1 ring-border/60 shadow-[0_30px_60px_-45px_rgb(15_23_42/0.8)]"} ${box}`}>
                  {it.link ? (
                    <a href={it.link} target="_blank" rel="noopener noreferrer" className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                      {picture}
                    </a>
                  ) : (
                    picture
                  )}
                  {(it.caption || it.body) && (
                    <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/45 to-transparent p-4 text-white @md:p-6">
                      {it.caption && <p className="text-lg leading-8 font-black text-balance @md:text-xl">{it.caption}</p>}
                      {it.body && <p className="mt-1 max-w-2xl text-sm leading-7 text-white/85">{it.body}</p>}
                    </figcaption>
                  )}
                </figure>
              </li>
            );
          })}
        </ul>
        {count > 1 && (
          <>
            <button type="button" aria-label="اسلاید بعدی" onClick={() => go(at + 1)} className={`absolute end-4 top-1/2 -translate-y-1/2 ${arrow}`}>
              <ChevronRight aria-hidden className="size-5" />
            </button>
            <button type="button" aria-label="اسلاید قبلی" onClick={() => go(at - 1)} className={`absolute start-4 top-1/2 -translate-y-1/2 ${arrow}`}>
              <ChevronLeft aria-hidden className="size-5" />
            </button>
            {/* where you are, for a slider of more than a handful of pictures */}
            <p className="pointer-events-none absolute end-4 top-4 rounded-full bg-black/40 px-2.5 py-1 text-xs font-bold text-white tabular ring-1 ring-white/20 backdrop-blur-md">
              {toFaDigits(String(at + 1))} / {toFaDigits(String(count))}
            </p>
            <div className={edge ? "absolute bottom-5 start-5 flex items-center gap-3 rounded-full bg-black/40 px-3 py-2 ring-1 ring-white/20 backdrop-blur-md" : "mt-4 flex items-center justify-center gap-3"}>
              <ol className="flex items-center gap-2">
                {items.map((_, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      aria-label={`اسلاید ${toFaDigits(String(i + 1))}`}
                      aria-current={i === at || undefined}
                      onClick={() => go(i)}
                      className={`h-2.5 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${i === at ? (edge ? "w-7 bg-white" : "w-7 bg-primary") : edge ? "w-2.5 bg-white/45 hover:bg-white/70" : "w-2.5 bg-border hover:bg-muted-foreground/50"}`}
                    />
                  </li>
                ))}
              </ol>
              {!!every && (
                <button
                  type="button"
                  aria-label={stopped ? "پخش خودکار اسلایدها" : "توقف پخش خودکار"}
                  onClick={() => setStopped((x) => !x)}
                  className={`grid size-9 place-items-center rounded-full ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${edge ? "text-white/85 ring-white/25 hover:bg-white/15 hover:text-white focus-visible:outline-white" : "text-muted-foreground ring-border/70 hover:bg-muted hover:text-foreground focus-visible:outline-primary"}`}
                >
                  {stopped ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}

/** Big numbers as tiles that count up once they scroll into view. */
export function Stats({ s }: { s: StatsPageSection }) {
  const look = useContext(LookContext);
  if (!s.items.length) return null;
  const center = look.align !== "start";
  const cols = s.items.length >= 4 ? "@3xl:grid-cols-4" : s.items.length === 3 ? "@2xl:grid-cols-3" : "";
  return (
    <Shell title={s.title?.trim() || undefined} eyebrow="در یک نگاه">
      <dl className={`grid grid-cols-1 gap-4 @sm:grid-cols-2 ${cols}`}>
        {s.items.map((it, i) => (
          <div
            key={i}
            className={`group relative isolate flex flex-col gap-2 overflow-hidden rounded-[1.5rem] bg-card p-6 ring-1 ring-border/60 shadow-[0_24px_50px_-40px_rgb(15_23_42/0.55)] transition-transform duration-300 hover:-translate-y-1 motion-reduce:transform-none @2xl:p-7 [.hero-band_&]:bg-white/[0.06] [.hero-band_&]:ring-white/15 ${center ? "items-center text-center" : ""}`}
          >
            <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-primary via-[#7b5cff] to-gold-bright" />
            <span aria-hidden className="absolute -top-16 start-1/2 -z-10 size-40 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl transition-opacity duration-500 group-hover:opacity-100 [@media(hover:hover)]:opacity-60 rtl:translate-x-1/2" />
            <dt className="order-2 text-[0.95rem] font-bold text-foreground/80 [.hero-band_&]:text-white/80">{it.label}</dt>
            <dd className="order-1 bg-gradient-to-l from-primary to-[#7b5cff] bg-clip-text pb-1 tabular text-5xl leading-tight font-black text-transparent @2xl:text-6xl [.hero-band_&]:from-gold-bright [.hero-band_&]:to-white">
              <CountUp value={it.value} />
            </dd>
            {it.note && <dd className="order-3 text-xs text-muted-foreground [.hero-band_&]:text-white/60">{it.note}</dd>}
          </div>
        ))}
      </dl>
    </Shell>
  );
}

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
/** A figure such as «۱۲۰+» counted up from zero the first time it is seen; reduced motion shows it as is. */
function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<number | null>(null); // null: the final figure
  const parts = value.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d))).match(/^(\D*)(\d+)(.*)$/);
  useEffect(() => {
    const m = value.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d))).match(/^(\D*)(\d+)(.*)$/);
    const el = ref.current;
    if (!m || !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = Number(m[2]);
    // a timer measured against the clock, not animation frames: it always reaches the final figure,
    // even in a background tab where frames are paused
    let timer = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        const t0 = Date.now();
        timer = window.setInterval(() => {
          const p = Math.min(1, (Date.now() - t0) / 1400);
          setShown(p < 1 ? Math.round(target * (1 - Math.pow(1 - p, 3))) : null);
          if (p >= 1) window.clearInterval(timer);
        }, 30);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearInterval(timer);
    };
  }, [value]);
  const text = parts && shown !== null ? `${parts[1]}${shown}${parts[3]}` : value;
  return (
    <span ref={ref}>
      <span aria-hidden>{toFaDigits(text)}</span>
      <span className="sr-only">{toFaDigits(value)}</span>
    </span>
  );
}

/** A call to action: centred and stacked, or (aligned to the start) text and button side by side. */
export function Cta({ s, href }: { s: CtaPageSection; href: string | null }) {
  const look = useContext(LookContext);
  const center = look.align !== "start";
  const plain = look.variant === "plain";
  const label = s.buttonLabel?.trim() || (s.target === "call" ? "ارسال مقاله" : s.target === "register" ? "ثبت‌نام" : "بیشتر بدانید");
  const external = s.target === "link";
  const button =
    href &&
    (external ? (
      <a href={href} target="_blank" rel="noopener" className="inline-flex h-13 shrink-0 items-center gap-2 rounded-full bg-gold-bright px-7 font-bold text-[#1a1440] shadow-[0_18px_40px_-16px] shadow-gold-bright/60 transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transform-none">
        {label}
        <ExternalLink aria-hidden className="size-4" />
      </a>
    ) : (
      <a href={href} className="inline-flex h-13 shrink-0 items-center gap-2 rounded-full bg-gold-bright px-7 font-bold text-[#1a1440] shadow-[0_18px_40px_-16px] shadow-gold-bright/60 transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transform-none">
        {label}
        <ArrowLeft aria-hidden className="size-4" />
      </a>
    ));
  return (
    <section className={`relative isolate overflow-hidden ${plain ? "py-4 text-inherit!" : "hero-band rounded-[2.25rem] px-7 py-14 text-white! shadow-[0_40px_80px_-40px_rgb(15_23_42/0.7)] sm:px-14 sm:py-16"}`}>
      {!plain && (
        <>
          <HeroBackdrop />
          <div aria-hidden className="absolute -top-24 end-0 -z-10 size-80 rounded-full bg-gold-bright/15 blur-3xl" />
        </>
      )}
      <div className={`relative flex gap-8 ${center ? "flex-col items-center text-center" : "flex-col md:flex-row md:items-center md:justify-between"}`}>
        <div className={`flex flex-col gap-4 ${center ? "items-center" : ""}`}>
          {look.eyebrow && (
            <p className={`inline-flex items-center gap-2.5 text-sm font-bold ${plain ? "text-primary [.hero-band_&]:text-gold-bright" : "text-gold-bright"}`}>
              <span aria-hidden className="h-0.5 w-6 rounded-full bg-current" />
              {look.eyebrow}
            </p>
          )}
          <h2 className="max-w-3xl text-3xl leading-[1.4] font-black tracking-tight text-balance sm:text-4xl">{s.title}</h2>
          {(s.body || look.intro) && <p className={`max-w-2xl text-[1.05rem] leading-8 ${plain ? "text-muted-foreground [.hero-band_&]:text-white/75" : "text-white/75"}`}>{s.body || look.intro}</p>}
        </div>
        {button}
      </div>
    </section>
  );
}

export function FreeText({ s }: { s: TextPageSection }) {
  if (!s.html.trim() && !s.title?.trim()) return null;
  return (
    <Shell title={s.title?.trim() || undefined} eyebrow="درباره‌ی همایش">
      <div className="rich rich-feature text-[1.02rem] [&>p]:max-w-prose" dangerouslySetInnerHTML={{ __html: s.html }} />
    </Shell>
  );
}

export function About({ html }: { html: string }) {
  return (
    <Shell title="درباره رویداد" eyebrow="معرفی">
      <div className="rich max-w-prose text-[1.02rem]" dangerouslySetInnerHTML={{ __html: html }} />
    </Shell>
  );
}

/** The hero's main button. */
export function JumpLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="inline-flex h-13 items-center gap-2 rounded-full bg-white px-7 font-bold text-[#0b1f52] shadow-[0_18px_40px_-16px_rgb(0_0_0/0.7)] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transform-none">
      {children}
      <ArrowLeft aria-hidden className="size-4" />
    </a>
  );
}
