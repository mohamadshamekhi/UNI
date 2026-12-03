"use client";

import { ArrowLeft, ArrowRight, BarChart3, CalendarClock, CalendarDays, Check, Clock, Download, ExternalLink, FileText, MapPin, Megaphone, Users, Video, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { fmtBytes, fmtDate, fmtDateTime, fmtNum, fmtRial, toFaDigits } from "@uni/shared/format";
import { EVENT_STATUS } from "@uni/shared/labels";
import { Badge } from "@uni/shared/ui/badge";
import type { AnnouncementsPageSection, BannerPageSection, CtaPageSection, StatsPageSection, DatesPageSection, DownloadsPageSection, EventDetail, EventPageSection, PeoplePageSection, RowBackground, RowLayout, SectionAlign, SectionVariant, SponsorsPageSection, TextPageSection } from "@uni/shared/types";
import { HERO_PILL, HeroBackdrop, HeroCurve } from "./hero-band";

/**
 * Conference page building blocks. They speak the site's own visual language (navy hero band with
 * aurora, gold accents, soft cards) so an organiser's page looks like part of the university site.
 */

export const fileUrl = (slug: string, eventId: string, fileId: string) => `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${fileId}`;

const tehranDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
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

export function Hero({ e, slug, image, title, subtitle, countdown = true, cta, first = true, bleed = true }: { e: EventDetail; slug: string; image: string | null; title?: string; subtitle?: string; countdown?: boolean; cta: ReactNode; first?: boolean; /** false: inside a box (the panel preview) */ bleed?: boolean }) {
  const st = EVENT_STATUS[e.status];
  return (
    // full-bleed band under the site header (negative margins: direction-free and sticky-safe); the
    // site layout clips the scrollbar-width overflow
    <section aria-labelledby="event-title" className={`hero-band relative isolate overflow-hidden text-white ${bleed ? "mx-[calc(50%-50vw)]" : "rounded-2xl"} ${first && bleed ? "-mt-12" : ""}`}>
      <HeroBackdrop />
      {/* keeps the text side dark enough for white type whatever the aurora drifts behind it */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-l from-[#06122e]/85 via-[#06122e]/45 to-transparent" />
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 pt-10 pb-24 sm:px-6 sm:pb-28 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:px-8 lg:pt-14 lg:pb-32">
        <div className="enter flex min-w-0 flex-col gap-5">
          <Link href={`/${slug}/events`} className="inline-flex w-fit items-center gap-1.5 text-sm text-white/70 hover:text-white">
            <ArrowRight aria-hidden className="size-4" />
            همه رویدادها
          </Link>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${HERO_PILL[st.tone]}`}>
              <span aria-hidden className="size-1.5 rounded-full bg-current" />
              {st.label}
            </span>
            {e.category && <span className="rounded-full bg-white/10 px-3 py-1 text-white/85 ring-1 ring-white/15">{e.category}</span>}
            {e.host && <span className="text-white/70">میزبان: {e.host.nameFa}</span>}
          </div>
          <div>
            {subtitle && <p className="mb-2 text-base font-bold text-gold-bright sm:text-lg">{subtitle}</p>}
            <h1 id="event-title" className="text-3xl leading-[1.45] font-black text-balance sm:text-4xl lg:text-5xl lg:leading-[1.35]">
              {title?.trim() || e.title}
            </h1>
            {e.organizer && <p className="mt-3 text-white/75">برگزارکننده: {e.organizer}</p>}
          </div>
          <ul className="flex flex-wrap gap-2 text-sm" aria-label="خلاصه رویداد">
            <HeroChip icon={CalendarDays}>{fmtDateTime(e.startsAt)}</HeroChip>
            {e.location && <HeroChip icon={MapPin}>{e.location}</HeroChip>}
            {e.onlineUrl && <HeroChip icon={Video}>برخط</HeroChip>}
            <HeroChip icon={Wallet}>{e.feeAmount ? fmtRial(e.feeAmount) : "رایگان"}</HeroChip>
          </ul>
          <div className="flex flex-wrap items-center gap-3">{cta}</div>
          {countdown && <Countdown startsAt={e.startsAt} endsAt={e.endsAt} />}
        </div>
        {image && (
          // below the text on phones, beside it from lg up
          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div aria-hidden className="absolute -inset-6 rounded-[2.5rem] bg-gradient-to-br from-[#2f6bff]/40 via-[#7b5cff]/30 to-gold-bright/30 blur-2xl" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt="" className="float-slow relative aspect-[4/3] w-full rounded-[2rem] object-cover shadow-[0_40px_80px_-30px_rgb(0_0_0/0.7)] ring-1 ring-white/20" />
          </div>
        )}
      </div>
      <HeroCurve />
    </section>
  );
}

function HeroChip({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 ring-1 ring-white/15 backdrop-blur">
      <Icon aria-hidden className="size-4 text-gold-bright" />
      <span className="tabular">{children}</span>
    </li>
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
      <p className="inline-flex w-fit items-center gap-2 rounded-full bg-emerald-400/20 px-4 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-300/40">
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
    <div className="flex items-center gap-3" role="timer" aria-label={`تا آغاز رویداد ${parts.map((p) => `${toFaDigits(String(p.n))} ${p.label}`).join(" و ")}`}>
      <span className="text-sm text-white/70">تا آغاز</span>
      <div aria-hidden className="flex gap-2">
        {parts.map((p) => (
          <span key={p.label} className="flex min-w-14 flex-col items-center rounded-2xl bg-white/10 px-2.5 py-1.5 ring-1 ring-white/15">
            <span className="tabular text-xl leading-7 font-black">{toFaDigits(String(p.n).padStart(2, "0"))}</span>
            <span className="text-[0.7rem] text-white/65">{p.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The title block when the organiser moved it into the side column (no hero then). */
export function CompactTitle({ e }: { e: EventDetail }) {
  return (
    <header className="flex flex-col gap-2 rounded-[1.75rem] border border-border/70 bg-card p-6">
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

/** Sticky chips to the page's sections; the one in view is marked. */
export function SectionNav({ items }: { items: { id: string; label: string }[] }) {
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
    <nav aria-label="بخش‌های این صفحه" className="sticky top-16 z-30 -mt-8 mx-[calc(50%-50vw)] border-b border-border/60 bg-background/85 backdrop-blur-xl">
      <ul className="mx-auto flex w-full max-w-6xl gap-1.5 overflow-x-auto px-4 py-2.5 [scrollbar-width:none] sm:px-6 lg:px-8">
        {items.map((i) => (
          <li key={i.id} className="shrink-0">
            <a
              href={`#${i.id}`}
              aria-current={active === i.id ? "true" : undefined}
              className="inline-flex h-9 items-center rounded-full px-3.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=true]:bg-primary aria-[current=true]:font-semibold aria-[current=true]:text-on-primary"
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
};
const BG: Record<RowBackground, string> = {
  none: "",
  soft: "bg-muted/50 border-y border-border/60",
  brand: "hero-band text-white [&_section]:text-foreground",
};

/** One organiser row: a full-width band with its columns laid out inside the page width. */
export function Band({ layout, background = "none", width = "contained", children }: { layout: RowLayout; background?: RowBackground; width?: "contained" | "full"; children: ReactNode }) {
  const tinted = background !== "none";
  return (
    <div className={`relative isolate mx-[calc(50%-50vw)] ${BG[background]} ${tinted ? "my-6 py-12" : "py-5"}`}>
      {background === "brand" && <HeroBackdrop />}
      <div className={`relative mx-auto grid w-full items-start gap-8 ${width === "full" ? "px-4 sm:px-8 lg:px-12" : "max-w-6xl px-4"} ${GRID[layout]}`}>{children}</div>
    </div>
  );
}

// ─── shared section frame ──────────────────────────────────────────────────

/** The organiser's style for the section being drawn (panel → section → «ظاهر و متن»). */
type Look = { title?: string; eyebrow?: string; intro?: string; align?: SectionAlign; variant?: SectionVariant };
const LookContext = createContext<Look>({});

/** Wraps one placed section: hands its style to the frame, or draws the heading itself for blocks without one. */
export function Framed({ id, s, shell, children }: { id: string; s: EventPageSection; shell: boolean; children: ReactNode }) {
  const look: Look = { title: s.type === "header" || s.type === "cover" || s.type === "details" || s.type === "description" || s.type === "registration" ? s.title : undefined, eyebrow: s.eyebrow, intro: s.intro, align: s.align, variant: s.variant };
  return (
    <div id={id} className="min-w-0 scroll-mt-36">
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
function Heading({ look, icon: Icon, fallback, headingId }: { look: Look; icon?: LucideIcon; fallback?: string; headingId?: string }) {
  const title = look.title?.trim() || fallback;
  if (!title && !look.eyebrow && !look.intro) return null;
  const center = look.align === "center";
  return (
    <header className={`mb-5 flex flex-col gap-2 ${center ? "items-center text-center" : ""}`}>
      {look.eyebrow && (
        <p className="inline-flex items-center gap-2 text-sm font-bold text-primary [.hero-band_&]:text-gold-bright">
          <span aria-hidden className="h-px w-6 bg-current" />
          {look.eyebrow}
        </p>
      )}
      {title && (
        <h2 id={headingId} className={`flex items-center gap-3 font-black ${look.eyebrow || look.intro ? "text-2xl" : "text-xl"}`}>
          {Icon && !center && (
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Icon className="size-5" />
            </span>
          )}
          {title}
        </h2>
      )}
      {look.intro && <p className={`max-w-2xl leading-8 text-muted-foreground [.hero-band_&]:text-white/75`}>{look.intro}</p>}
    </header>
  );
}

export function Shell({ icon, title, children, className = "" }: { icon?: LucideIcon; title?: string; children: ReactNode; className?: string }) {
  const headingId = useId();
  const look = useContext(LookContext);
  const named = !!(look.title?.trim() || title);
  const frame = look.variant === "plain" ? "text-inherit!" : "rounded-[1.75rem] border border-border/70 bg-card p-6 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_18px_40px_-28px_rgb(15_23_42/0.35)] sm:p-7";
  return (
    <section aria-labelledby={named ? headingId : undefined} className={`${frame} ${className}`}>
      <Heading look={look} icon={icon} fallback={title} headingId={headingId} />
      {children}
    </section>
  );
}

// ─── built-in blocks ───────────────────────────────────────────────────────

export function Facts({ e }: { e: EventDetail }) {
  const pct = e.capacity ? Math.min(100, Math.round((e.taken / e.capacity) * 100)) : null;
  return (
    <dl data-guide="event-info" className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
      <Fact icon={CalendarDays} label="زمان برگزاری">
        {fmtDateTime(e.startsAt)}
        <span className="block text-sm font-normal text-muted-foreground">تا {fmtDateTime(e.endsAt)}</span>
      </Fact>
      {e.location && <Fact icon={MapPin} label="مکان">{e.location}</Fact>}
      {e.onlineUrl && (
        <Fact icon={Video} label="برخط">
          {e.onlineUrl === "registered-only" ? (
            <span className="text-sm font-normal text-muted-foreground">پیوند پس از ثبت‌نام نمایش داده می‌شود</span>
          ) : (
            <a href={e.onlineUrl} target="_blank" rel="noopener noreferrer" dir="ltr" className="text-sm break-all text-primary underline">
              {e.onlineUrl}
            </a>
          )}
        </Fact>
      )}
      {e.capacity && (
        <Fact icon={Users} label="ظرفیت">
          {fmtNum(e.taken)} از {fmtNum(e.capacity)} نفر
          <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-gradient-to-l from-primary to-gold-bright" style={{ width: `${pct}%` }} />
          </span>
        </Fact>
      )}
      <Fact icon={Wallet} label="هزینه">{e.feeAmount ? fmtRial(e.feeAmount) : "رایگان"}</Fact>
      {e.registrationDeadline && <Fact icon={Clock} label="مهلت ثبت‌نام">{fmtDateTime(e.registrationDeadline)}</Fact>}
    </dl>
  );
}

function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-[1.25rem] border border-border/70 bg-card p-4">
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary/15 to-gold-bright/20 text-primary">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 font-bold leading-7 tabular">{children}</dd>
      </div>
    </div>
  );
}

// ─── organiser's sections ──────────────────────────────────────────────────

export function Banner({ s, slug, eventId }: { s: BannerPageSection; slug: string; eventId: string }) {
  const src = s.fileId ? fileUrl(slug, eventId, s.fileId) : null;
  if (!src && !s.subtitle) return null;
  return (
    <section className={`hero-band relative isolate overflow-hidden rounded-[1.75rem] ${s.size === "short" ? "aspect-[4/1] min-h-28" : "aspect-[16/6] min-h-44"}`}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={s.subtitle ?? ""} className="absolute inset-0 -z-10 size-full object-cover" />
      )}
      {s.subtitle && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-6 pt-12 pb-6 sm:px-8">
          <p className="text-lg leading-8 font-black text-white sm:text-2xl sm:leading-10">{s.subtitle}</p>
        </div>
      )}
    </section>
  );
}

/** Key dates as a timeline: past ones checked off, the next one counting down. */
export function KeyDates({ s }: { s: DatesPageSection }) {
  const now = useNow();
  if (!s.rows.length) return null;
  const today = tehranDay(new Date(now));
  const next = s.rows.findIndex((r) => r.date >= today);
  return (
    <Shell icon={CalendarClock} title={s.title?.trim() || "تاریخ‌های مهم"}>
      <ol className="relative">
        {s.rows.map((r, i) => {
          const past = r.date < today;
          const isNext = i === next;
          const left = isNext ? daysUntil(r.date, today) : 0;
          return (
            <li key={i} className="relative flex gap-4 pb-6 last:pb-0">
              {i < s.rows.length - 1 && <span aria-hidden className={`absolute top-6 bottom-0 start-[11px] w-0.5 ${past ? "bg-primary/40" : "bg-border"}`} />}
              <span aria-hidden className="relative mt-1 grid size-6 shrink-0 place-items-center">
                {isNext && <span className="absolute inset-0 rounded-full bg-primary/30 motion-safe:animate-ping" />}
                <span className={`relative grid size-6 place-items-center rounded-full ring-4 ring-card ${past ? "bg-primary/15 text-primary" : isNext ? "bg-primary text-on-primary" : "border-2 border-border bg-card"}`}>
                  {past && <Check className="size-3.5" strokeWidth={3} />}
                </span>
              </span>
              <div className={`min-w-0 flex-1 ${past ? "opacity-60" : ""}`}>
                <p className="font-semibold leading-6">{r.label}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2">
                  <time dateTime={r.date} className={`tabular text-lg font-black ${isNext ? "text-primary" : ""}`}>
                    {fmtDate(`${r.date}T12:00:00Z`)}
                  </time>
                  {r.note && <Badge tone="warning">{r.note}</Badge>}
                  {isNext && <Badge tone="info">{left === 0 ? "امروز" : `${toFaDigits(String(left))} روز مانده`}</Badge>}
                  {past && <span className="sr-only">(گذشته)</span>}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </Shell>
  );
}

export function People({ s, slug, eventId }: { s: PeoplePageSection; slug: string; eventId: string }) {
  const center = useContext(LookContext).align === "center";
  if (!s.items.length) return null;
  return (
    <Shell icon={Users} title={s.title?.trim() || "سخنرانان"}>
      <ul className={`flex flex-wrap gap-4 [&>li]:w-[calc(50%-0.5rem)] sm:[&>li]:w-44 ${center ? "justify-center" : ""}`}>
        {s.items.map((p, i) => {
          const initials = p.name
            .replace(/^(دکتر|مهندس|استاد|پروفسور)\s+/, "")
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join("‌");
          const body = (
            <>
              <span className="mx-auto block size-28 rounded-full bg-gradient-to-br from-primary via-[#7b5cff] to-gold-bright p-[3px] transition-transform duration-300 group-hover:scale-[1.04]">
                <span className="grid size-full place-items-center overflow-hidden rounded-full bg-muted text-2xl font-black text-muted-foreground ring-4 ring-card">
                  {p.fileId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={fileUrl(slug, eventId, p.fileId)} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <span aria-hidden>{initials}</span>
                  )}
                </span>
              </span>
              <span className="mt-4 flex items-center justify-center gap-1 font-bold leading-7">
                {p.name}
                {p.link && <ExternalLink aria-hidden className="size-3.5 text-muted-foreground" />}
              </span>
              {p.role && <span className="mt-0.5 block text-sm leading-6 text-muted-foreground">{p.role}</span>}
            </>
          );
          return (
            <li key={i} className="text-center">
              {p.link ? (
                <a href={p.link} target="_blank" rel="noopener noreferrer" className="group block rounded-3xl p-4 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-primary">
                  {body}
                </a>
              ) : (
                <div className="group p-4">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}

/** Logo wall; on hover-capable screens logos come into colour under the pointer. */
export function Sponsors({ s, slug, eventId }: { s: SponsorsPageSection; slug: string; eventId: string }) {
  const center = useContext(LookContext).align === "center";
  if (!s.items.length) return null;
  return (
    <Shell title={s.title?.trim() || "حامیان و نمایه‌ها"}>
      <ul className={`flex flex-wrap gap-4 [&>li]:w-[calc(50%-0.5rem)] sm:[&>li]:w-[10.5rem] ${center ? "justify-center" : ""}`}>
        {s.items.map((p, i) => {
          const body = p.fileId ? (
            // logos sit on white so they keep their colours in dark mode too
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={fileUrl(slug, eventId, p.fileId)}
              alt={p.name}
              title={p.name}
              loading="lazy"
              className="max-h-full max-w-full object-contain transition duration-300 [@media(hover:hover)]:opacity-75 [@media(hover:hover)]:grayscale group-hover:opacity-100 group-hover:grayscale-0 group-focus-visible:opacity-100 group-focus-visible:grayscale-0"
            />
          ) : (
            <span className="text-center text-sm leading-6 font-bold text-slate-700">{p.name}</span>
          );
          const box = "group flex h-28 items-center justify-center rounded-2xl border border-border/70 bg-white p-4 transition-shadow";
          return (
            <li key={i}>
              {p.link ? (
                <a href={p.link} target="_blank" rel="noopener noreferrer" aria-label={p.name} className={`${box} hover:shadow-lg focus-visible:outline-2 focus-visible:outline-primary`}>
                  {body}
                </a>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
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

export function Downloads({ s, slug, eventId, files }: { s: DownloadsPageSection; slug: string; eventId: string; files: Record<string, { mimeType: string; sizeBytes: number }> }) {
  if (!s.items.length) return null;
  return (
    <Shell icon={Download} title={s.title?.trim() || "فایل‌ها"}>
      <ul className="flex flex-col gap-2.5">
        {s.items.map((d, i) => {
          const m = files[d.fileId];
          const kind = (m && FILE_KIND[m.mimeType]) ?? { label: "فایل", cls: "bg-muted text-muted-foreground" };
          return (
            <li key={i}>
              <a
                href={`${fileUrl(slug, eventId, d.fileId)}?download=1`}
                download
                className="group flex items-center gap-3 rounded-2xl border border-border/70 p-3 transition-colors hover:border-primary/40 hover:bg-primary/[0.03] focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span aria-hidden className={`grid size-12 shrink-0 place-items-center rounded-xl text-xs font-black ${kind.cls}`}>
                  {kind.label === "تصویر" ? <FileText className="size-5" /> : kind.label}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-7">{d.name}</span>
                  <span className="block text-xs text-muted-foreground">{[kind.label, m ? fmtBytes(m.sizeBytes) : null, d.note].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-on-primary">
                  <Download aria-hidden className="size-4" />
                  <span className="sr-only">دانلود</span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}

/** The first announcement is featured (with its poster); the rest follow as a compact list. */
export function Announcements({ s, slug, eventId }: { s: AnnouncementsPageSection; slug: string; eventId: string }) {
  const [weekAgo] = useState(() => tehranDay(new Date(Date.now() - 7 * 86_400_000)));
  if (!s.items.length) return null;
  const [first, ...rest] = s.items;
  const meta = (date: string) => (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <time dateTime={date} className="tabular">
        {fmtDate(`${date}T12:00:00Z`)}
      </time>
      {date >= weekAgo && <Badge tone="info">تازه</Badge>}
    </p>
  );
  const poster = (fileId: string, title: string, cls: string) => (
    <a href={fileUrl(slug, eventId, fileId)} target="_blank" rel="noopener" className={`block shrink-0 overflow-hidden rounded-2xl ring-1 ring-border/70 ${cls}`} aria-label={`پوستر «${title}» در اندازه‌ی کامل`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={fileUrl(slug, eventId, fileId)} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 hover:scale-105" />
    </a>
  );
  return (
    <Shell icon={Megaphone} title={s.title?.trim() || "اطلاعیه‌ها"}>
      <article className="grid gap-5 rounded-3xl bg-gradient-to-br from-primary/[0.06] to-gold-bright/[0.08] p-5 sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-start">
        <div className="min-w-0">
          {meta(first!.date)}
          <h3 className="mt-2 text-lg leading-8 font-black">{first!.title}</h3>
          {first!.body && <p className="mt-2 leading-8 whitespace-pre-line text-muted-foreground">{first!.body}</p>}
        </div>
        {first!.fileId && poster(first!.fileId, first!.title, "aspect-[3/4] w-full sm:w-44")}
      </article>
      {rest.length > 0 && (
        <ol className="mt-4 flex flex-col divide-y divide-border">
          {rest.map((a, i) => (
            <li key={i} className="flex gap-4 py-4">
              {a.fileId && poster(a.fileId, a.title, "size-16")}
              <div className="min-w-0 flex-1">
                {meta(a.date)}
                <h3 className="mt-1 font-bold leading-7">{a.title}</h3>
                {a.body && <p className="mt-1 text-sm leading-7 whitespace-pre-line text-muted-foreground">{a.body}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Shell>
  );
}

export function Stats({ s }: { s: StatsPageSection }) {
  const look = useContext(LookContext);
  if (!s.items.length) return null;
  const center = look.align === "center";
  return (
    <Shell icon={BarChart3} title={s.title?.trim() || undefined}>
      <dl className={`grid grid-cols-2 gap-x-6 gap-y-8 ${s.items.length >= 4 ? "md:grid-cols-4" : s.items.length === 3 ? "md:grid-cols-3" : ""}`}>
        {s.items.map((it, i) => (
          <div key={i} className={`flex flex-col gap-1 border-s-2 border-gold/60 ps-4 ${center ? "items-center border-s-0 ps-0 text-center" : ""}`}>
            <dt className="order-2 text-sm font-semibold text-muted-foreground [.hero-band_&]:text-white/75">{it.label}</dt>
            <dd className="order-1 tabular text-4xl leading-tight font-black text-primary sm:text-5xl [.hero-band_&]:text-gold-bright">{toFaDigits(it.value)}</dd>
            {it.note && <dd className="order-3 text-xs text-muted-foreground [.hero-band_&]:text-white/60">{it.note}</dd>}
          </div>
        ))}
      </dl>
    </Shell>
  );
}

/** A banner-like call to action; the button goes to registration, the call for papers or a web address. */
export function Cta({ s, href }: { s: CtaPageSection; href: string | null }) {
  const look = useContext(LookContext);
  const center = look.align !== "start";
  const plain = look.variant === "plain";
  const label = s.buttonLabel?.trim() || (s.target === "call" ? "ارسال مقاله" : s.target === "register" ? "ثبت‌نام" : "بیشتر بدانید");
  const external = s.target === "link";
  return (
    <section className={`relative isolate overflow-hidden ${plain ? "py-4 text-inherit!" : "hero-band rounded-[1.75rem] px-6 py-12 text-white! shadow-[0_30px_60px_-30px_rgb(15_23_42/0.6)] sm:px-12"}`}>
      {!plain && <HeroBackdrop />}
      <div className={`relative flex flex-col gap-4 ${center ? "items-center text-center" : ""}`}>
        {look.eyebrow && <p className={`text-sm font-bold ${plain ? "text-primary [.hero-band_&]:text-gold-bright" : "text-gold-bright"}`}>{look.eyebrow}</p>}
        <h2 className="max-w-3xl text-2xl leading-[1.5] font-black text-balance sm:text-3xl">{s.title}</h2>
        {(s.body || look.intro) && <p className={`max-w-2xl leading-8 ${plain ? "text-muted-foreground [.hero-band_&]:text-white/75" : "text-white/80"}`}>{s.body || look.intro}</p>}
        {href &&
          (external ? (
            <a href={href} target="_blank" rel="noopener" className="mt-2 inline-flex h-12 items-center gap-2 rounded-full bg-gold-bright px-6 text-sm font-bold text-[#1a1440] shadow-lg transition-transform hover:-translate-y-0.5 motion-reduce:transform-none">
              {label}
              <ExternalLink aria-hidden className="size-4" />
            </a>
          ) : (
            <a href={href} className="mt-2 inline-flex h-12 items-center gap-2 rounded-full bg-gold-bright px-6 text-sm font-bold text-[#1a1440] shadow-lg transition-transform hover:-translate-y-0.5 motion-reduce:transform-none">
              {label}
              <ArrowLeft aria-hidden className="size-4" />
            </a>
          ))}
      </div>
    </section>
  );
}

export function FreeText({ s }: { s: TextPageSection }) {
  if (!s.html.trim() && !s.title?.trim()) return null;
  return (
    <Shell title={s.title?.trim() || undefined}>
      <div className="rich max-w-prose" dangerouslySetInnerHTML={{ __html: s.html }} />
    </Shell>
  );
}

export function About({ html }: { html: string }) {
  return (
    <Shell title="درباره رویداد">
      <div className="rich max-w-prose" dangerouslySetInnerHTML={{ __html: html }} />
    </Shell>
  );
}

/** Small "jump to registration" link used where the hero shows no buttons. */
export function JumpLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-[#0b1f52] shadow-[0_12px_30px_-12px_rgb(0_0_0/0.6)] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
      {children}
      <ArrowLeft aria-hidden className="size-4" />
    </a>
  );
}
