"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toFaDigits } from "../format";
import type { BadgePerson } from "../types";

/**
 * EVT-12 — the badge itself: one card per person, the same on the participant's screen, on the
 * organiser's print sheet and at the door. 90×125mm, so four fit on an A4 and one fits a holder.
 */

const faDate = (iso: string) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Tehran" }).format(new Date(iso));

export interface BadgeEvent {
  title: string;
  startsAt: string;
  endsAt: string;
  location: string | null;
  organizer: string | null;
}

function useQr(text: string) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(text, { margin: 0, width: 420, errorCorrectionLevel: "M", color: { dark: "#0b1220ff", light: "#ffffffff" } })
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [text]);
  return src;
}

export function BadgeCard({ person, event, dayTitle }: { person: BadgePerson; event: BadgeEvent; dayTitle?: (dayId: string | null) => string | null }) {
  const qr = useQr(`UNI:${person.code}`);
  const sameDay = event.startsAt.slice(0, 10) === event.endsAt.slice(0, 10);
  const when = sameDay ? faDate(event.startsAt) : `${faDate(event.startsAt)} تا ${faDate(event.endsAt)}`;
  const rows = [
    ...person.workshops.map((w) => ({ id: `w-${w.id}`, title: w.title, note: [dayTitle?.(w.dayId), w.room].filter(Boolean).join(" · ") })),
    ...person.addons.map((a) => ({ id: `a-${a.id}`, title: a.title, note: [dayTitle?.(a.dayId), a.qty > 1 ? `${toFaDigits(String(a.qty))} عدد` : null].filter(Boolean).join(" · ") })),
  ];

  return (
    <article
      data-badge
      className="flex w-[90mm] max-w-full break-inside-avoid flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white text-slate-900 shadow-sm print:shadow-none"
      style={{ minHeight: "125mm" }}
    >
      <header className="bg-slate-900 px-4 py-3 text-white">
        <p className="truncate text-[11px] text-white/70">{event.organizer ?? "کارت ورود"}</p>
        <h3 className="mt-0.5 line-clamp-2 text-sm font-extrabold leading-6">{event.title}</h3>
      </header>

      <div className="flex grow flex-col items-center gap-3 px-4 py-4 text-center">
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${person.kind === "companion" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>
          {person.kind === "companion" ? "همراه" : (person.ticket ?? "شرکت‌کننده")}
        </span>
        <h4 className="text-balance text-xl font-black leading-7">{person.fullName}</h4>
        {person.subtitle ? <p className="-mt-1 text-xs text-slate-500">{person.subtitle}</p> : null}

        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={`کد کارت ${person.code}`} className="size-[34mm]" />
        ) : (
          <span className="grid size-[34mm] place-items-center rounded-lg bg-slate-100 text-[11px] text-slate-400">QR</span>
        )}
        <p className="font-mono text-base font-bold tracking-[0.3em]">{person.code}</p>

        {rows.length ? (
          <ul className="mt-1 w-full space-y-1 text-start">
            {rows.slice(0, 5).map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-2 border-b border-dashed border-slate-200 pb-1 text-[11px]">
                <span className="truncate font-semibold">{r.title}</span>
                {r.note ? <span className="shrink-0 text-slate-500">{r.note}</span> : null}
              </li>
            ))}
            {rows.length > 5 ? <li className="text-[11px] text-slate-500">و {toFaDigits(String(rows.length - 5))} مورد دیگر</li> : null}
          </ul>
        ) : null}
      </div>

      <footer className="border-t border-slate-200 px-4 py-2 text-[10px] text-slate-500">
        <p className="truncate">{toFaDigits(when)}</p>
        {event.location ? <p className="truncate">{event.location}</p> : null}
      </footer>
    </article>
  );
}

/** A page of badges: on screen a grid, on paper four to an A4 with nothing else around them. */
export function BadgeSheet({ children }: { children: React.ReactNode }) {
  return (
    <>
      <style>{`@media print { @page { size: A4; margin: 8mm } body { background: #fff } [data-print-hide] { display: none !important } }`}</style>
      <div className="flex flex-wrap justify-center gap-4 print:gap-2">{children}</div>
    </>
  );
}
