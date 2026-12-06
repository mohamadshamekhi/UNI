"use client";

import { ChevronDown, Maximize2, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toFaDigits } from "@uni/shared/format";
import type { AnnouncementsPageSection } from "@uni/shared/types";
import { fileUrl } from "@uni/shared/ui/conference";

const jalali = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: "Asia/Tehran", ...o }).format(d);
const day = (date: string) => new Date(`${date}T12:00:00Z`);
/** calendar day in Tehran, as the announcements store it (YYYY-MM-DD) */
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

type Item = AnnouncementsPageSection["items"][number];

/**
 * The whole archive of a conference's announcements: searchable, newest first and grouped by
 * month, so dozens of notices stay scannable instead of running down the page as one list.
 */
export function AnnouncementArchive({ s, slug, eventId }: { s: AnnouncementsPageSection; slug: string; eventId: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const [weekAgo] = useState(() => {
    const d = new Date(Date.now() - 7 * 86_400_000);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  });

  // newest first, keeping each item's place in the original list so «بیشتر» stays on the right card
  const all = useMemo(() => s.items.map((it, i) => ({ it, i })).sort((a, b) => b.it.date.localeCompare(a.it.date)), [s.items]);
  const needle = q.trim();
  const found = useMemo(() => (needle ? all.filter(({ it }) => `${it.title} ${it.body ?? ""}`.includes(needle)) : all), [all, needle]);
  // one block per Persian month, in the order the items already have
  const months = useMemo(() => {
    const out: { key: string; label: string; rows: typeof found }[] = [];
    for (const row of found) {
      const label = `${jalali(day(row.it.date), { month: "long" })} ${jalali(day(row.it.date), { year: "numeric" })}`;
      const last = out[out.length - 1];
      if (last?.key === label) last.rows.push(row);
      else out.push({ key: label, label, rows: [row] });
    }
    return out;
  }, [found]);
  const now = today();

  return (
    <section aria-label="آرشیو اطلاعیه‌ها" className="flex flex-col gap-7">
      {/* the search stays in reach while scrolling a long archive */}
      <div className="sticky top-[4.5rem] z-20 -mx-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-background/85 px-2 py-2 backdrop-blur">
        <p className="text-sm text-muted-foreground">
          {needle ? (
            <>
              <span className="font-bold text-foreground tabular">{toFaDigits(String(found.length))}</span> نتیجه از {toFaDigits(String(all.length))} اطلاعیه
            </>
          ) : (
            <>
              <span className="font-bold text-foreground tabular">{toFaDigits(String(all.length))}</span> اطلاعیه، از تازه‌ترین
            </>
          )}
        </p>
        <div className="relative w-full sm:w-80">
          <Search aria-hidden className="pointer-events-none absolute inset-y-0 start-3.5 my-auto size-4 text-muted-foreground" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="جست‌وجو در اطلاعیه‌ها"
            placeholder="جست‌وجو در اطلاعیه‌ها…"
            className="h-11 w-full rounded-full bg-muted/60 ps-10 pe-10 text-sm ring-1 ring-border/70 transition-colors placeholder:text-muted-foreground focus:bg-card focus:outline-2 focus:outline-offset-2 focus:outline-primary [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button type="button" aria-label="پاک کردن جست‌وجو" onClick={() => setQ("")} className="absolute inset-y-0 end-2 my-auto grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
      </div>

      {months.length === 0 ? (
        <p className="rounded-[1.5rem] bg-muted/50 p-10 text-center text-muted-foreground">اطلاعیه‌ای با «{needle}» پیدا نشد.</p>
      ) : (
        months.map((m) => (
          <section key={m.key} aria-label={m.label} className="flex flex-col gap-4">
            <h2 className="flex items-center gap-3 text-sm font-black text-muted-foreground">
              <span aria-hidden className="h-0.5 w-6 rounded-full bg-gold-bright" />
              {m.label}
              <span aria-hidden className="h-px flex-1 bg-border/70" />
              <span className="tabular text-xs font-bold text-muted-foreground/80">{toFaDigits(String(m.rows.length))}</span>
            </h2>
            <ol className="grid gap-3 @3xl:grid-cols-2">
              {m.rows.map(({ it, i }) => (
                <li key={i}>
                  <Card it={it} slug={slug} eventId={eventId} fresh={it.date >= weekAgo && it.date <= now} open={open.has(i)} onToggle={() => setOpen((x) => new Set(x.has(i) ? [...x].filter((y) => y !== i) : [...x, i]))} />
                </li>
              ))}
            </ol>
          </section>
        ))
      )}
    </section>
  );
}

function Card({ it, slug, eventId, fresh, open, onToggle }: { it: Item; slug: string; eventId: string; fresh: boolean; open: boolean; onToggle: () => void }) {
  const d = day(it.date);
  const long = (it.body?.length ?? 0) > 150;
  const poster = it.fileId ? fileUrl(slug, eventId, it.fileId) : null;
  return (
    <article className="group flex h-full gap-4 rounded-[1.25rem] bg-card p-4 ring-1 ring-border/60 transition-[box-shadow,transform,outline-color] duration-300 hover:-translate-y-0.5 hover:shadow-[0_26px_50px_-40px_rgb(15_23_42/0.6)] hover:ring-primary/35 motion-reduce:transform-none">
      <time dateTime={it.date} className="flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-muted/70 leading-none ring-1 ring-border/60 transition-colors group-hover:bg-primary/[0.07]">
        <span className="tabular text-xl font-black">{jalali(d, { day: "numeric" })}</span>
        <span className="mt-1 text-[0.7rem] font-semibold text-muted-foreground">{jalali(d, { month: "long" })}</span>
      </time>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h3 className="flex flex-wrap items-center gap-2 leading-7 font-bold text-pretty">
          {it.title}
          {fresh && <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[0.7rem] font-bold text-emerald-700 dark:text-emerald-300">تازه</span>}
        </h3>
        {it.body && <p className={`max-w-prose text-sm leading-7 whitespace-pre-line text-muted-foreground ${open ? "" : "line-clamp-3"}`}>{it.body}</p>}
        {long && (
          <button type="button" onClick={onToggle} aria-expanded={open} className="inline-flex w-fit cursor-pointer items-center gap-1 text-sm font-bold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            {open ? "بستن" : "ادامه‌ی متن"}
            <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {poster && (
        <a href={poster} target="_blank" rel="noopener" aria-label={`پوستر «${it.title}» در اندازه‌ی کامل`} className="relative hidden size-20 shrink-0 overflow-hidden rounded-xl ring-1 ring-border/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary @sm:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={poster} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none" />
          <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/35 text-white opacity-0 transition-opacity group-hover:opacity-100">
            <Maximize2 className="size-4" />
          </span>
        </a>
      )}
    </article>
  );
}
