"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, MapPin, Printer, UserRound, Video } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api } from "@uni/shared/api";
import { toFaDigits } from "@uni/shared/format";
import { QueryView } from "@uni/shared/ui/states";
import type { EventProgram, EventSessionRow, SessionKind } from "@uni/shared/types";

/** EVT-15 — the programme of a conference, day by day, as a visitor reads it. */

const KIND_LABEL: Record<SessionKind, string> = {
  ceremony: "مراسم",
  talk: "سخنرانی",
  panel: "میزگرد",
  poster: "پوستر",
  workshop: "کارگاه",
  break: "پذیرایی",
  other: "نشست",
};

const faDay = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran" }).format(new Date(`${iso}T00:00:00+03:30`)) : "";
const shortDay = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { day: "numeric", month: "long", timeZone: "Asia/Tehran" }).format(new Date(`${iso}T00:00:00+03:30`)) : "";
const clock = (iso?: string | null) =>
  iso ? toFaDigits(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Tehran" }).format(new Date(iso))) : "";

export default function ProgramPage() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const [active, setActive] = useState(0);
  const q = useQuery({ queryKey: ["program", tenant, id], queryFn: () => api<EventProgram>(`/v1/events/${id}/program`, { tenant }) });

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <Link href={`/${tenant}/events/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground print:hidden">
        <ArrowRight aria-hidden className="size-4" />
        بازگشت به صفحه همایش
      </Link>

      <QueryView query={q} isEmpty={(d) => d.days.every((x) => x.sessions.length === 0)} empty={<Empty />}>
        {(p) => {
          const days = p.days.filter((d) => d.sessions.length);
          return (
            <>
              <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-primary">{p.event.title}</p>
                  <h1 className="mt-1 text-2xl font-extrabold">برنامه همایش</h1>
                  <p className="mt-1 text-sm leading-7 text-muted-foreground">
                    ساعت‌ها به وقت تهران است.{p.event.location ? ` محل برگزاری: ${p.event.location}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-border px-5 text-sm font-semibold hover:bg-muted print:hidden"
                >
                  <Printer aria-hidden className="size-4" />
                  چاپ برنامه
                </button>
              </header>

              {days.length > 1 ? (
                <div role="tablist" aria-label="روزهای همایش" className="mt-6 flex flex-wrap gap-2 print:hidden">
                  {days.map((d, i) => (
                    <button
                      key={d.id ?? "none"}
                      role="tab"
                      type="button"
                      aria-selected={i === Math.min(active, days.length - 1)}
                      onClick={() => setActive(i)}
                      className={`h-10 cursor-pointer rounded-full border px-4 text-sm transition ${
                        i === Math.min(active, days.length - 1) ? "border-primary bg-primary text-on-primary font-semibold" : "border-border hover:bg-muted"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays aria-hidden className="size-4" />
                        {d.title || shortDay(d.day) || "بدون روز مشخص"}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}

              {/* on screen only the chosen day; on paper the whole programme */}
              <div className="mt-6 grid gap-10">
                {days.map((d, i) => (
                  <section key={d.id ?? "none"} className={i === Math.min(active, days.length - 1) ? "" : "hidden print:block"}>
                    <h2 className="text-lg font-bold">{d.title || faDay(d.day) || "بدون روز مشخص"}</h2>
                    {d.title && d.day ? <p className="mt-0.5 text-sm text-muted-foreground">{faDay(d.day)}</p> : null}
                    <ol className="mt-4 grid gap-3">
                      {d.sessions.map((s) => (
                        <li key={s.id}>
                          <Session session={s} />
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}
              </div>
            </>
          );
        }}
      </QueryView>
    </main>
  );
}

function Session({ session: s }: { session: EventSessionRow }) {
  const quiet = s.kind === "break";
  return (
    <article className={`overflow-hidden rounded-2xl border ${quiet ? "border-dashed border-border bg-muted/40" : "border-border bg-card shadow-sm"}`}>
      <div className="flex flex-wrap gap-4 p-4 sm:p-5">
        <div className="w-20 shrink-0 text-sm">
          <span className="block font-bold tabular-nums">{clock(s.startsAt) || "—"}</span>
          {s.endsAt ? <span className="block text-xs text-muted-foreground tabular-nums">تا {clock(s.endsAt)}</span> : null}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`text-base ${quiet ? "font-medium" : "font-bold"}`}>{s.title}</h3>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{KIND_LABEL[s.kind]}</span>
          </div>
          {s.description ? <p className="mt-1.5 text-sm leading-7 text-muted-foreground">{s.description}</p> : null}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {s.room ? (
              <span className="inline-flex items-center gap-1">
                <MapPin aria-hidden className="size-3.5" />
                {s.room}
              </span>
            ) : null}
            {s.chair ? (
              <span className="inline-flex items-center gap-1">
                <UserRound aria-hidden className="size-3.5" />
                رئیس نشست: {s.chair}
              </span>
            ) : null}
            {s.onlineUrl ? (
              <a href={s.onlineUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline print:hidden">
                <Video aria-hidden className="size-3.5" />
                پخش آنلاین
              </a>
            ) : null}
          </div>

          {s.items.length ? (
            <ol className="mt-3 grid gap-2 border-t border-border pt-3">
              {s.items.map((i) => (
                <li key={i.id} className="flex flex-wrap gap-3 text-sm">
                  <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">{clock(i.startsAt) || "—"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium leading-6">{i.title}</span>
                    {i.presenter || i.affiliation ? (
                      <span className="block text-xs leading-6 text-muted-foreground">{[i.presenter, i.affiliation].filter(Boolean).join(" — ")}</span>
                    ) : null}
                    {i.note ? <span className="block text-xs leading-6 text-muted-foreground">{i.note}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function Empty() {
  return (
    <div className="mt-8 rounded-2xl border border-dashed border-border p-10 text-center">
      <CalendarDays aria-hidden className="mx-auto size-8 text-muted-foreground" />
      <p className="mt-3 font-semibold">برنامه همایش هنوز منتشر نشده است</p>
      <p className="mt-1 text-sm text-muted-foreground">به‌زودی زمان‌بندی نشست‌ها در همین صفحه قرار می‌گیرد.</p>
    </div>
  );
}
