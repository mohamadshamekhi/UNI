"use client";

import { BadgePercent, BedDouble, Bus, Check, GraduationCap, Lock, MapPin, Package, Trash2, UserPlus, Users, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtNum, fmtRial, toFaDigits } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import type { AddonKind, EventAddon, EventBasket, EventDay, EventDetail, EventQuote, EventTicket, EventWorkshop } from "@uni/shared/types";

/**
 * EVT-10/11 — the whole basket in one panel: the group the visitor belongs to, the workshops and
 * the meals or beds of each day, the people they bring, and a discount code. The total always
 * comes back from the server (`/quote`), so what the page shows and what the invoice says can
 * never drift apart.
 */

export const emptyBasket = (): EventBasket => ({ ticketId: null, workshopIds: [], addons: [], companions: [] });

const ADDON_ICON: Record<AddonKind, LucideIcon> = { meal: UtensilsCrossed, accommodation: BedDouble, transfer: Bus, tour: MapPin, other: Package };
const faDay = (iso: string) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran" }).format(new Date(`${iso}T00:00:00+03:30`));
const clock = (iso: string | null) => (iso ? new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran" }).format(new Date(iso)) : null);

export function RegistrationBasket({
  e,
  slug,
  basket,
  onBasket,
  quote,
  onQuote,
}: {
  e: EventDetail;
  slug: string;
  basket: EventBasket;
  onBasket: (b: EventBasket) => void;
  quote: EventQuote | null;
  onQuote: (q: EventQuote | null) => void;
}) {
  const name = useId();
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = e.tickets.find((t) => t.id === basket.ticketId) ?? null;
  const needsTicket = e.tickets.length > 0;
  // the quote follows the basket; a run that finishes after a newer one must not overwrite it
  const run = useRef(0);

  useEffect(() => {
    if (needsTicket && !basket.ticketId) return onQuote(null);
    const mine = ++run.current;
    const timer = setTimeout(() => {
      void api<EventQuote>(`/v1/events/${e.id}/quote`, { method: "POST", tenant: slug, body: { ...basket, discountCode: basket.discountCode } })
        .then((q) => mine === run.current && onQuote(q))
        .catch(() => mine === run.current && onQuote(null));
    }, 150);
    return () => clearTimeout(timer);
    // onQuote is a setState from the page; re-running on its identity would loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(basket), e.id, slug, needsTicket]);

  const applyCode = async () => {
    setBusy(true);
    setCodeError(null);
    try {
      const q = await api<EventQuote>(`/v1/events/${e.id}/quote`, { method: "POST", tenant: slug, body: { ...basket, discountCode: code.trim() } });
      onQuote(q);
      onBasket({ ...basket, discountCode: code.trim() });
    } catch (err) {
      setCodeError(errorMessage(err));
      onBasket({ ...basket, discountCode: undefined });
    } finally {
      setBusy(false);
    }
  };

  // what one person (the payer, or a companion) picked
  const picks = (who: number | null) => (who === null ? { workshopIds: basket.workshopIds, addons: basket.addons } : { workshopIds: basket.companions[who]!.workshopIds, addons: basket.companions[who]!.addons });
  const setPicks = (who: number | null, patch: { workshopIds?: string[]; addons?: { id: string; qty: number }[] }) =>
    onBasket(
      who === null
        ? { ...basket, ...patch }
        : { ...basket, companions: basket.companions.map((c, i) => (i === who ? { ...c, ...patch } : c)) },
    );
  const toggleWorkshop = (who: number | null, id: string) => {
    const { workshopIds } = picks(who);
    setPicks(who, { workshopIds: workshopIds.includes(id) ? workshopIds.filter((x) => x !== id) : [...workshopIds, id] });
  };
  const setQty = (who: number | null, id: string, qty: number) => {
    const { addons } = picks(who);
    setPicks(who, { addons: qty <= 0 ? addons.filter((a) => a.id !== id) : addons.some((a) => a.id === id) ? addons.map((a) => (a.id === id ? { ...a, qty } : a)) : [...addons, { id, qty }] });
  };

  const days = e.days.length ? e.days : null;
  const extrasOfDay = (dayId: string | null) => ({
    workshops: e.workshops.filter((w) => w.dayId === dayId),
    addons: e.addons.filter((a) => a.dayId === dayId),
  });
  const loose = extrasOfDay(null);

  return (
    <div className="flex flex-col gap-5">
      {needsTicket && (
        <fieldset>
          <legend className="mb-2 text-sm font-bold">گروه ثبت‌نام</legend>
          <ul className="flex flex-col gap-2">
            {e.tickets.map((t) => (
              <li key={t.id}>
                <TicketOption t={t} name={name} chosen={basket.ticketId === t.id} onPick={() => onBasket({ ...basket, ticketId: t.id })} />
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {(e.workshops.length > 0 || e.addons.length > 0) && (
        <section aria-labelledby={`${name}-extras`} className="flex flex-col gap-3">
          <h3 id={`${name}-extras`} className="text-sm font-bold">
            کارگاه‌ها، غذا و اسکان
          </h3>
          {days?.map((d) => {
            const { workshops, addons } = extrasOfDay(d.id);
            if (!workshops.length && !addons.length) return null;
            return <DayGroup key={d.id} day={d} workshops={workshops} addons={addons} picks={picks(null)} onToggle={(id) => toggleWorkshop(null, id)} onQty={(id, q) => setQty(null, id, q)} />;
          })}
          {(loose.workshops.length > 0 || loose.addons.length > 0) && (
            <DayGroup day={null} workshops={loose.workshops} addons={loose.addons} picks={picks(null)} onToggle={(id) => toggleWorkshop(null, id)} onQty={(id, q) => setQty(null, id, q)} />
          )}
        </section>
      )}

      {e.companions.enabled && (
        <Companions
          e={e}
          basket={basket}
          onBasket={onBasket}
          picks={picks}
          onToggle={toggleWorkshop}
          onQty={setQty}
        />
      )}

      {(!needsTicket || chosen) && (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${name}-code`} className="text-sm font-bold">
            کد تخفیف
          </label>
          <div className="flex gap-2">
            <input
              id={`${name}-code`}
              dir="ltr"
              value={code}
              maxLength={32}
              placeholder="اختیاری"
              onChange={(ev) => setCode(ev.target.value)}
              aria-invalid={!!codeError}
              aria-describedby={codeError ? `${name}-code-err` : undefined}
              className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-card px-3 font-mono text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            />
            <Button variant="secondary" loading={busy} disabled={!code.trim()} onClick={() => void applyCode()}>
              اعمال
            </Button>
          </div>
          {codeError && (
            <p id={`${name}-code-err`} role="alert" className="text-sm text-danger">
              {codeError}
            </p>
          )}
          {quote && quote.discount > 0 && (
            <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success-bg px-3 py-1 text-sm font-semibold text-success">
              <BadgePercent aria-hidden className="size-4" />
              {quote.code} اعمال شد — {fmtRial(quote.discount)} تخفیف
            </p>
          )}
        </div>
      )}

      {quote && quote.lines.length > 0 && (
        <dl className="flex flex-col gap-1.5 rounded-2xl bg-muted/50 p-4 text-sm">
          {quote.lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-3">
              <dt className="min-w-0 text-muted-foreground">
                {l.who !== null && <span aria-hidden className="me-1 text-xs">↳</span>}
                {l.title}
                {l.qty > 1 && <span className="tabular"> ×{toFaDigits(String(l.qty))}</span>}
              </dt>
              <dd className="tabular shrink-0">{fmtRial(l.amount)}</dd>
            </div>
          ))}
          {quote.discount > 0 && (
            <div className="flex justify-between text-success">
              <dt>تخفیف</dt>
              <dd className="tabular">−{fmtRial(quote.discount)}</dd>
            </div>
          )}
          <div className="mt-1 flex justify-between border-t border-border/70 pt-2 text-base font-black">
            <dt>قابل پرداخت</dt>
            <dd className="tabular">{quote.total ? fmtRial(quote.total) : "رایگان"}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}

function TicketOption({ t, name, chosen, onPick }: { t: EventTicket; name: string; chosen: boolean; onPick: () => void }) {
  const blocked = !t.open || !t.eligible;
  const why = !t.eligible ? "شرایط این گروه را ندارید" : t.remaining === 0 ? "ظرفیت این گروه تکمیل است" : "در حال حاضر قابل انتخاب نیست";
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3.5 ring-1 transition-colors ${
        blocked ? "cursor-not-allowed bg-muted/40 text-muted-foreground ring-border/50" : chosen ? "bg-primary/[0.07] ring-2 ring-primary" : "bg-card ring-border/70 hover:ring-primary/50"
      }`}
    >
      <input type="radio" name={name} value={t.id} disabled={blocked} checked={chosen} onChange={onPick} className="sr-only" />
      <span aria-hidden className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ring-1 ${chosen ? "bg-primary text-on-primary ring-primary" : "ring-border"}`}>
        {chosen ? <Check className="size-3" /> : blocked ? <Lock className="size-2.5" /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-bold text-foreground">{t.title}</span>
          <span className="font-black tabular">{t.amount ? fmtRial(t.amount) : "رایگان"}</span>
        </span>
        {t.note && <span className="mt-0.5 block text-sm leading-6">{t.note}</span>}
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {t.remaining !== null && (
            <span className="inline-flex items-center gap-1">
              <Users aria-hidden className="size-3.5" />
              {t.remaining > 0 ? `${fmtNum(t.remaining)} جای باقی‌مانده` : "تکمیل"}
            </span>
          )}
          {t.requiresDocs && <span className="text-muted-foreground">نیازمند بارگذاری مدرک</span>}
          {blocked && <span className="text-muted-foreground">{why}</span>}
        </span>
      </span>
    </label>
  );
}

/** The workshops and extras of one day, under that day's heading. */
function DayGroup({
  day,
  workshops,
  addons,
  picks,
  onToggle,
  onQty,
}: {
  day: EventDay | null;
  workshops: EventWorkshop[];
  addons: EventAddon[];
  picks: { workshopIds: string[]; addons: { id: string; qty: number }[] };
  onToggle: (id: string) => void;
  onQty: (id: string, qty: number) => void;
}) {
  return (
    <div className="rounded-2xl bg-card p-3.5 ring-1 ring-border/70">
      <p className="mb-2 flex items-baseline gap-2 text-sm font-bold">
        <span className="inline-block size-1.5 shrink-0 rounded-full bg-gold-bright" />
        {day ? day.title || faDay(day.day) : "در طول همایش"}
        {day?.title && <span className="text-xs font-medium text-muted-foreground">{faDay(day.day)}</span>}
      </p>
      <ul className="flex flex-col gap-1.5">
        {workshops.map((w) => {
          const on = picks.workshopIds.includes(w.id);
          const full = w.remaining === 0 && !on;
          return (
            <li key={w.id}>
              <label className={`flex items-start gap-2.5 rounded-xl p-2.5 text-sm transition-colors ${full ? "text-muted-foreground" : "cursor-pointer hover:bg-muted/60"} ${on ? "bg-primary/[0.07]" : ""}`}>
                <input type="checkbox" checked={on} disabled={full} onChange={() => onToggle(w.id)} className="mt-1 size-4 accent-[var(--color-primary)]" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                      <GraduationCap aria-hidden className="size-4 text-gold-strong" />
                      {w.title}
                    </span>
                    <span className="tabular font-bold">{w.amount ? fmtRial(w.amount) : "رایگان"}</span>
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {[w.presenter, w.room, clock(w.startsAt), w.certificate ? "گواهی‌دار" : null, full ? "تکمیل" : w.remaining !== null ? `${fmtNum(w.remaining)} جای باقی‌مانده` : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
        {addons.map((a) => {
          const Icon = ADDON_ICON[a.kind];
          const qty = picks.addons.find((x) => x.id === a.id)?.qty ?? 0;
          const max = Math.min(a.maxQty, a.remaining === null ? a.maxQty : a.remaining + qty);
          return (
            <li key={a.id} className={`flex items-center gap-2.5 rounded-xl p-2.5 text-sm ${qty ? "bg-primary/[0.07]" : ""}`}>
              <Icon aria-hidden className="size-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-foreground">{a.title}</span>
                {a.note && <span className="block text-xs text-muted-foreground">{a.note}</span>}
              </span>
              <span className="tabular shrink-0 font-bold">{a.amount ? fmtRial(a.amount) : "رایگان"}</span>
              {a.maxQty > 1 ? (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-muted p-0.5">
                  <button type="button" aria-label={`کم‌کردن ${a.title}`} disabled={!qty} onClick={() => onQty(a.id, qty - 1)} className="grid size-7 cursor-pointer place-items-center rounded-full hover:bg-card disabled:opacity-40">
                    −
                  </button>
                  <span className="tabular w-5 text-center font-bold">{toFaDigits(String(qty))}</span>
                  <button type="button" aria-label={`افزودن ${a.title}`} disabled={qty >= max} onClick={() => onQty(a.id, qty + 1)} className="grid size-7 cursor-pointer place-items-center rounded-full hover:bg-card disabled:opacity-40">
                    +
                  </button>
                </span>
              ) : (
                <input type="checkbox" aria-label={a.title} checked={!!qty} disabled={a.remaining === 0 && !qty} onChange={() => onQty(a.id, qty ? 0 : 1)} className="size-4 shrink-0 accent-[var(--color-primary)]" />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The people brought along: a name each, and the extras that are open to them. */
function Companions({
  e,
  basket,
  onBasket,
  picks,
  onToggle,
  onQty,
}: {
  e: EventDetail;
  basket: EventBasket;
  onBasket: (b: EventBasket) => void;
  picks: (who: number | null) => { workshopIds: string[]; addons: { id: string; qty: number }[] };
  onToggle: (who: number | null, id: string) => void;
  onQty: (who: number | null, id: string, qty: number) => void;
}) {
  const open = { workshops: e.workshops.filter((w) => w.forCompanions), addons: e.addons.filter((a) => a.forCompanions) };
  const add = () => onBasket({ ...basket, companions: [...basket.companions, { fullName: "", workshopIds: [], addons: [] }] });
  const drop = (i: number) => onBasket({ ...basket, companions: basket.companions.filter((_, j) => j !== i) });
  const edit = (i: number, patch: Partial<(typeof basket.companions)[number]>) => onBasket({ ...basket, companions: basket.companions.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <section aria-labelledby="companions" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id="companions" className="text-sm font-bold">
          همراهان
        </h3>
        <span className="text-xs text-muted-foreground">
          {e.companions.fee ? `هر همراه ${fmtRial(e.companions.fee)}` : "بدون هزینه"} · حداکثر {toFaDigits(String(e.companions.max))} نفر
        </span>
      </div>
      {basket.companions.map((c, i) => (
        <div key={i} className="flex flex-col gap-2.5 rounded-2xl bg-card p-3.5 ring-1 ring-border/70">
          <div className="flex items-center gap-2">
            <input
              value={c.fullName}
              maxLength={120}
              placeholder="نام و نام خانوادگی همراه"
              onChange={(ev) => edit(i, { fullName: ev.target.value })}
              className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            />
            <input
              value={c.relation ?? ""}
              maxLength={60}
              placeholder="نسبت"
              onChange={(ev) => edit(i, { relation: ev.target.value })}
              className="h-10 w-24 shrink-0 rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            />
            <Button variant="ghost" size="sm" className="text-danger" aria-label={`حذف همراه ${i + 1}`} onClick={() => drop(i)}>
              <Trash2 aria-hidden className="size-4" />
            </Button>
          </div>
          {(open.workshops.length > 0 || open.addons.length > 0) && (
            <DayGroup day={null} workshops={open.workshops} addons={open.addons} picks={picks(i)} onToggle={(id) => onToggle(i, id)} onQty={(id, q) => onQty(i, id, q)} />
          )}
        </div>
      ))}
      {basket.companions.length < e.companions.max && (
        <Button variant="secondary" onClick={add} className="w-fit">
          <UserPlus aria-hidden className="size-4" />
          افزودن همراه
        </Button>
      )}
    </section>
  );
}

/** The price shown on the ticket stub before anything is picked: the cheapest group on sale. */
export function fromPrice(tickets: EventTicket[]) {
  const open = tickets.filter((t) => t.open);
  if (!open.length) return null;
  const min = Math.min(...open.map((t) => t.amount));
  const max = Math.max(...open.map((t) => t.amount));
  if (!max) return "رایگان";
  return min === max ? fmtRial(min) : `از ${fmtRial(min)}`;
}
