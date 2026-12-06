"use client";

import { BadgePercent, Check, Lock, Ticket as TicketIcon, Users } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtNum, fmtRial } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import type { EventQuote, EventTicket } from "@uni/shared/types";

/**
 * EVT-10 — the visitor picks the group they belong to and, if they have one, types a discount
 * code. The total always comes back from the server (`/quote`), so what the page shows and what
 * the invoice says can never drift apart.
 */
export function TicketPicker({
  tickets,
  slug,
  eventId,
  value,
  onChange,
  code,
  onCode,
  quote,
  onQuote,
}: {
  tickets: EventTicket[];
  slug: string;
  eventId: string;
  value: string | null;
  onChange: (id: string) => void;
  code: string;
  onCode: (code: string) => void;
  quote: EventQuote | null;
  onQuote: (q: EventQuote | null) => void;
}) {
  const name = useId();
  const [busy, setBusy] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const chosen = tickets.find((t) => t.id === value) ?? null;

  // the price of the chosen group, without a code, as soon as it is picked
  useEffect(() => {
    if (!value) return onQuote(null);
    let alive = true;
    void api<EventQuote>(`/v1/events/${eventId}/quote`, { method: "POST", tenant: slug, body: { ticketId: value } })
      .then((q) => alive && onQuote(q))
      .catch(() => alive && onQuote(null));
    return () => {
      alive = false;
    };
    // onQuote is a setState from the page; re-running on its identity would loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, eventId, slug]);

  const apply = async () => {
    if (!value) return;
    setBusy(true);
    setCodeError(null);
    try {
      onQuote(await api<EventQuote>(`/v1/events/${eventId}/quote`, { method: "POST", tenant: slug, body: { ticketId: value, discountCode: code.trim() || undefined } }));
    } catch (err) {
      setCodeError(errorMessage(err));
      onQuote(await api<EventQuote>(`/v1/events/${eventId}/quote`, { method: "POST", tenant: slug, body: { ticketId: value } }).catch(() => null));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="mb-2 text-sm font-bold">گروه ثبت‌نام</legend>
        <ul className="flex flex-col gap-2">
          {tickets.map((t) => {
            const blocked = !t.open || !t.eligible;
            const why = !t.eligible ? "شرایط این گروه را ندارید" : t.remaining === 0 ? "ظرفیت این گروه تکمیل است" : "در حال حاضر قابل انتخاب نیست";
            return (
              <li key={t.id}>
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3.5 ring-1 transition-colors ${
                    blocked
                      ? "cursor-not-allowed bg-muted/40 text-muted-foreground ring-border/50"
                      : value === t.id
                        ? "bg-primary/[0.07] ring-2 ring-primary"
                        : "bg-card ring-border/70 hover:ring-primary/50"
                  }`}
                >
                  <input type="radio" name={name} value={t.id} disabled={blocked} checked={value === t.id} onChange={() => onChange(t.id)} className="peer sr-only" />
                  <span
                    aria-hidden
                    className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ring-1 ${value === t.id ? "bg-primary text-on-primary ring-primary" : "ring-border"}`}
                  >
                    {value === t.id ? <Check className="size-3" /> : blocked ? <Lock className="size-2.5" /> : null}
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
                      {t.requiresDocs && <span className="inline-flex items-center gap-1 text-muted-foreground">نیازمند بارگذاری مدرک</span>}
                      {blocked && <span className="text-muted-foreground">{why}</span>}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      {chosen && (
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
              onChange={(e) => onCode(e.target.value)}
              aria-invalid={!!codeError}
              aria-describedby={codeError ? `${name}-code-err` : undefined}
              className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-card px-3 font-mono text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            />
            <Button variant="secondary" loading={busy} disabled={!code.trim()} onClick={() => void apply()}>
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

      {quote && (
        <dl className="flex flex-col gap-1.5 rounded-2xl bg-muted/50 p-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">
              <TicketIcon aria-hidden className="me-1.5 inline size-4 align-text-bottom" />
              {chosen?.title}
            </dt>
            <dd className="tabular">{fmtRial(quote.subtotal)}</dd>
          </div>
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

/** The price shown on the ticket stub before anything is picked: the cheapest group on sale. */
export function fromPrice(tickets: EventTicket[]) {
  const open = tickets.filter((t) => t.open);
  if (!open.length) return null;
  const min = Math.min(...open.map((t) => t.amount));
  const max = Math.max(...open.map((t) => t.amount));
  if (!max) return "رایگان";
  return min === max ? fmtRial(min) : `از ${fmtRial(min)}`;
}
