"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Percent, Plus, Tag, Ticket, Trash2, Users, X } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtNum, fmtRial, toFaDigits } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@uni/shared/ui/field";
import { JalaliDateInput } from "@uni/shared/ui/jalali-date-input";
import { Card } from "@uni/shared/ui/layout";
import { useToast } from "@uni/shared/ui/toast";
import type { EventDay, EventDiscount, EventTicketAdmin } from "@uni/shared/types";

/**
 * EVT-10 — the money side of a conference, in one place: the days it runs over, the registration
 * groups (student / faculty / free, each with its own price, seats and sales window) and the
 * discount codes. Workshops, meals and beds attach to the days in the next step.
 */

/** Tehran is +03:30 all year: a day the organiser picked starts and ends there, not in UTC. */
const startOfDay = (d: string) => `${d}T00:00:00+03:30`;
const endOfDay = (d: string) => `${d}T23:59:59+03:30`;
const dayOf = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

export function TicketsEditor({ slug, eventId, disabled }: { slug: string; eventId: string; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled} className="grid gap-5">
      <Days slug={slug} eventId={eventId} />
      <Tickets slug={slug} eventId={eventId} />
      <Discounts slug={slug} eventId={eventId} />
    </fieldset>
  );
}

// ── days ───────────────────────────────────────────────────────────────────

function Days({ slug, eventId }: { slug: string; eventId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["event-days", slug, eventId], queryFn: () => api<EventDay[]>(`/v1/admin/events/${eventId}/days`, { tenant: slug }) });
  const [rows, setRows] = useState<{ day: string; title: string }[] | null>(null);
  const list = rows ?? (q.data ?? []).map((d) => ({ day: d.day, title: d.title ?? "" }));
  const set = (i: number, patch: Partial<{ day: string; title: string }>) => setRows(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = useMutation({
    mutationFn: () =>
      api(`/v1/admin/events/${eventId}/days`, {
        method: "POST",
        tenant: slug,
        body: { days: list.filter((r) => r.day).map((r) => ({ day: r.day, title: r.title.trim() || undefined })) },
      }),
    onSuccess: async () => {
      setRows(null);
      await qc.invalidateQueries({ queryKey: ["event-days", slug, eventId] });
      toast("روزهای همایش ذخیره شد.");
    },
    onError: (e) => toast(errorMessage(e)),
  });

  return (
    <Card
      title="روزهای همایش"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setRows([...list, { day: "", title: "" }])}>
            <Plus aria-hidden className="size-4" />
            افزودن روز
          </Button>
          {rows && (
            <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>
              <Check aria-hidden className="size-4" />
              ذخیره
            </Button>
          )}
        </div>
      }
    >
      <p className="mb-4 text-sm text-muted-foreground">
        همایش چندروزه را این‌جا روز به روز تعریف کنید. کارگاه‌ها، وعده‌های غذا و اسکان در گام بعد به همین روزها وصل می‌شوند.
      </p>
      {!list.length ? (
        <p className="rounded-xl bg-muted/50 p-6 text-center text-sm text-muted-foreground">هنوز روزی تعریف نشده است؛ برای همایش یک‌روزه هم لازم نیست.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((r, i) => (
            <li key={i} className="grid items-end gap-3 rounded-xl bg-muted/40 p-3 sm:grid-cols-[12rem_1fr_auto]">
              <Field label={`روز ${toFaDigits(String(i + 1))}`} required>
                {(p) => <JalaliDateInput {...p} value={r.day} onChange={(day) => set(i, { day })} />}
              </Field>
              <Field label="عنوان روز">{(p) => <Input {...p} value={r.title} maxLength={120} placeholder="روز افتتاحیه، کارگاه‌ها…" onChange={(e) => set(i, { title: e.target.value })} />}</Field>
              <Button size="sm" variant="ghost" className="text-danger" aria-label={`حذف روز ${toFaDigits(String(i + 1))}`} onClick={() => setRows(list.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ── registration groups ────────────────────────────────────────────────────

type TicketDraft = {
  id?: string;
  title: string;
  note: string;
  amount: number;
  capacity: number | null;
  from: string;
  to: string;
  audience: "event" | "members" | "authenticated";
  requiresDocs: boolean;
  active: boolean;
};

const draftOf = (t?: EventTicketAdmin): TicketDraft => ({
  id: t?.id,
  title: t?.title ?? "",
  note: t?.note ?? "",
  amount: t?.amount ?? 0,
  capacity: t?.capacity ?? null,
  from: dayOf(t?.salesFrom ?? null),
  to: dayOf(t?.salesTo ?? null),
  audience: t?.eligibility?.authenticated ? "authenticated" : t?.eligibility?.members ? "members" : "event",
  requiresDocs: t?.requiresDocs ?? false,
  active: t?.active ?? true,
});

function Tickets({ slug, eventId }: { slug: string; eventId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["event-tickets", slug, eventId], queryFn: () => api<EventTicketAdmin[]>(`/v1/admin/events/${eventId}/tickets`, { tenant: slug }) });
  const [draft, setDraft] = useState<TicketDraft | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["event-tickets", slug, eventId] });

  const save = useMutation({
    mutationFn: (d: TicketDraft) =>
      api(d.id ? `/v1/admin/events/${eventId}/tickets/${d.id}` : `/v1/admin/events/${eventId}/tickets`, {
        method: d.id ? "PATCH" : "POST",
        tenant: slug,
        body: {
          title: d.title.trim(),
          note: d.note.trim() || undefined,
          amount: d.amount,
          capacity: d.capacity,
          salesFrom: d.from ? startOfDay(d.from) : null,
          salesTo: d.to ? endOfDay(d.to) : null,
          eligibility: d.audience === "members" ? { members: true } : d.audience === "authenticated" ? { authenticated: true } : {},
          requiresDocs: d.requiresDocs,
          active: d.active,
          sort: 0,
        },
      }),
    onSuccess: async () => {
      setDraft(null);
      await refresh();
      toast("گروه ثبت‌نام ذخیره شد.");
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/v1/admin/events/${eventId}/tickets/${id}`, { method: "DELETE", tenant: slug }),
    onSuccess: async () => {
      await refresh();
      toast("گروه حذف شد.");
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const rows = q.data ?? [];
  return (
    <Card
      title="گروه‌های ثبت‌نام"
      actions={
        !draft && (
          <Button size="sm" onClick={() => setDraft(draftOf())}>
            <Plus aria-hidden className="size-4" />
            گروه تازه
          </Button>
        )
      }
    >
      <p className="mb-4 text-sm text-muted-foreground">
        هر گروه قیمت، ظرفیت، بازه‌ی فروش و شرط خودش را دارد — مثل «دانشجو»، «عضو هیئت علمی»، «آزاد». دو گروه با بازه‌ی فروش متفاوت یعنی نرخ زودهنگام. اگر هیچ گروهی
        تعریف نکنید، همان مبلغ واحدِ رویداد اعمال می‌شود.
      </p>

      {draft && <TicketForm draft={draft} onChange={setDraft} onCancel={() => setDraft(null)} onSave={() => save.mutate(draft)} saving={save.isPending} />}

      {!rows.length && !draft ? (
        <p className="rounded-xl bg-muted/50 p-6 text-center text-sm text-muted-foreground">گروهی تعریف نشده است.</p>
      ) : (
        <ul className="mt-4 grid gap-3 @3xl:grid-cols-2">
          {rows.map((t) => {
            const left = t.capacity === null ? null : Math.max(0, t.capacity - t.sold);
            return (
              <li key={t.id} className={`rounded-2xl border p-4 ${t.active ? "border-border bg-card" : "border-dashed border-border/70 bg-muted/30"}`}>
                <div className="flex items-start gap-3">
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <Ticket className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{t.title}</p>
                    {t.note && <p className="mt-0.5 text-sm text-muted-foreground">{t.note}</p>}
                    <dl className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <dt className="sr-only">مبلغ</dt>
                        <dd className="font-semibold text-foreground">{t.amount ? fmtRial(t.amount) : "رایگان"}</dd>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Users aria-hidden className="size-3.5" />
                        <dt className="sr-only">ثبت‌نام‌شده</dt>
                        <dd>
                          {fmtNum(t.sold)}
                          {t.capacity !== null && ` از ${fmtNum(t.capacity)}`}
                          {left === 0 && " — تکمیل"}
                        </dd>
                      </div>
                      {(t.salesFrom || t.salesTo) && (
                        <div className="flex items-center gap-1.5">
                          <CalendarDays aria-hidden className="size-3.5" />
                          <dt className="sr-only">بازه فروش</dt>
                          <dd>
                            {t.salesFrom ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { day: "numeric", month: "long", timeZone: "Asia/Tehran" }).format(new Date(t.salesFrom)) : "…"} تا{" "}
                            {t.salesTo ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { day: "numeric", month: "long", timeZone: "Asia/Tehran" }).format(new Date(t.salesTo)) : "…"}
                          </dd>
                        </div>
                      )}
                      {!t.active && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">غیرفعال</span>}
                      {t.requiresDocs && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">نیازمند مدرک</span>}
                    </dl>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setDraft(draftOf(t))}>
                      ویرایش
                    </Button>
                    <Button size="sm" variant="ghost" className="text-danger" disabled={!!t.sold} title={t.sold ? "برای این گروه ثبت‌نام انجام شده است" : undefined} onClick={() => remove.mutate(t.id)}>
                      <Trash2 aria-hidden className="size-4" />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function TicketForm({ draft, onChange, onCancel, onSave, saving }: { draft: TicketDraft; onChange: (d: TicketDraft) => void; onCancel: () => void; onSave: () => void; saving: boolean }) {
  const set = (patch: Partial<TicketDraft>) => onChange({ ...draft, ...patch });
  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/[0.03] p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="عنوان گروه" required className="sm:col-span-2">
          {(p) => <Input {...p} value={draft.title} maxLength={120} placeholder="دانشجو، عضو هیئت علمی، آزاد…" onChange={(e) => set({ title: e.target.value })} />}
        </Field>
        <Field label="توضیح کوتاه" className="sm:col-span-2">
          {(p) => <Textarea {...p} rows={2} value={draft.note} maxLength={300} placeholder="چه کسانی و با چه شرایطی در این گروه ثبت‌نام می‌کنند" onChange={(e) => set({ note: e.target.value })} />}
        </Field>
        <Field label="مبلغ (ریال)" hint="صفر یعنی رایگان">
          {(p) => <Input {...p} type="number" min={0} step={1000} value={draft.amount} onChange={(e) => set({ amount: Math.max(0, Number(e.target.value) || 0) })} />}
        </Field>
        <Field label="ظرفیت" hint="خالی یعنی بدون محدودیت">
          {(p) => <Input {...p} type="number" min={1} value={draft.capacity ?? ""} onChange={(e) => set({ capacity: e.target.value ? Number(e.target.value) : null })} />}
        </Field>
        <Field label="شروع فروش">{(p) => <JalaliDateInput {...p} value={draft.from} onChange={(from) => set({ from })} />}</Field>
        <Field label="پایان فروش">{(p) => <JalaliDateInput {...p} value={draft.to} onChange={(to) => set({ to })} />}</Field>
        <Field label="چه کسانی" hint="«مانند خود رویداد» یعنی همان شرط ثبت‌نام رویداد">
          {(p) => (
            <Select {...p} value={draft.audience} onChange={(e) => set({ audience: e.target.value as TicketDraft["audience"] })}>
              <option value="event">مانند خود رویداد</option>
              <option value="members">فقط اعضای دانشگاه</option>
              <option value="authenticated">هر کاربر دارای حساب</option>
            </Select>
          )}
        </Field>
        <div className="flex flex-col justify-end gap-2 pb-1">
          <Checkbox label="نیازمند بارگذاری مدرک" description="کارت دانشجویی، حکم کارگزینی…" checked={draft.requiresDocs} onChange={(e) => set({ requiresDocs: e.target.checked })} />
          <Checkbox label="فعال" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />
        </div>
      </div>
      <div className="mt-4 flex items-center gap-2">
        <Button loading={saving} disabled={!draft.title.trim()} onClick={onSave}>
          <Check aria-hidden className="size-4" />
          ذخیره گروه
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          <X aria-hidden className="size-4" />
          انصراف
        </Button>
      </div>
    </div>
  );
}

// ── discount codes ─────────────────────────────────────────────────────────

type DiscountDraft = { id?: string; code: string; kind: "percent" | "amount"; value: number; maxUses: number | null; perUserLimit: number; from: string; to: string; ticketIds: string[]; active: boolean };

const discountDraft = (d?: EventDiscount): DiscountDraft => ({
  id: d?.id,
  code: d?.code ?? "",
  kind: d?.kind ?? "percent",
  value: d?.value ?? 10,
  maxUses: d?.maxUses ?? null,
  perUserLimit: d?.perUserLimit ?? 1,
  from: dayOf(d?.validFrom ?? null),
  to: dayOf(d?.validTo ?? null),
  ticketIds: d?.ticketIds ?? [],
  active: d?.active ?? true,
});

function Discounts({ slug, eventId }: { slug: string; eventId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["event-discounts", slug, eventId], queryFn: () => api<EventDiscount[]>(`/v1/admin/events/${eventId}/discounts`, { tenant: slug }) });
  const tickets = useQuery({ queryKey: ["event-tickets", slug, eventId], queryFn: () => api<EventTicketAdmin[]>(`/v1/admin/events/${eventId}/tickets`, { tenant: slug }) });
  const [draft, setDraft] = useState<DiscountDraft | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["event-discounts", slug, eventId] });

  const save = useMutation({
    mutationFn: (d: DiscountDraft) =>
      api(d.id ? `/v1/admin/events/${eventId}/discounts/${d.id}` : `/v1/admin/events/${eventId}/discounts`, {
        method: d.id ? "PATCH" : "POST",
        tenant: slug,
        body: {
          code: d.code.trim(),
          kind: d.kind,
          value: d.value,
          maxUses: d.maxUses,
          perUserLimit: d.perUserLimit,
          validFrom: d.from ? startOfDay(d.from) : null,
          validTo: d.to ? endOfDay(d.to) : null,
          ticketIds: d.ticketIds,
          active: d.active,
        },
      }),
    onSuccess: async () => {
      setDraft(null);
      await refresh();
      toast("کد تخفیف ذخیره شد.");
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const disable = useMutation({
    mutationFn: (id: string) => api(`/v1/admin/events/${eventId}/discounts/${id}`, { method: "DELETE", tenant: slug }),
    onSuccess: async () => {
      await refresh();
      toast("کد غیرفعال شد.");
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const rows = q.data ?? [];
  const set = (patch: Partial<DiscountDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  return (
    <Card
      title="کدهای تخفیف"
      actions={
        !draft && (
          <Button size="sm" variant="secondary" onClick={() => setDraft(discountDraft())}>
            <Plus aria-hidden className="size-4" />
            کد تازه
          </Button>
        )
      }
    >
      {draft && (
        <div className="rounded-2xl border border-primary/30 bg-primary/[0.03] p-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="کد" required hint="حروف انگلیسی، عدد، - و _">
              {(p) => <Input {...p} dir="ltr" className="font-mono" value={draft.code} maxLength={32} placeholder="EARLY1404" onChange={(e) => set({ code: e.target.value })} />}
            </Field>
            <Field label="نوع">
              {(p) => (
                <Select {...p} value={draft.kind} onChange={(e) => set({ kind: e.target.value as "percent" | "amount" })}>
                  <option value="percent">درصدی</option>
                  <option value="amount">مبلغ ثابت</option>
                </Select>
              )}
            </Field>
            <Field label={draft.kind === "percent" ? "درصد" : "مبلغ (ریال)"} required>
              {(p) => <Input {...p} type="number" min={1} max={draft.kind === "percent" ? 100 : undefined} value={draft.value} onChange={(e) => set({ value: Math.max(1, Number(e.target.value) || 1) })} />}
            </Field>
            <Field label="سقف کل استفاده" hint="خالی یعنی بی‌نهایت">
              {(p) => <Input {...p} type="number" min={1} value={draft.maxUses ?? ""} onChange={(e) => set({ maxUses: e.target.value ? Number(e.target.value) : null })} />}
            </Field>
            <Field label="سقف برای هر نفر">{(p) => <Input {...p} type="number" min={1} value={draft.perUserLimit} onChange={(e) => set({ perUserLimit: Math.max(1, Number(e.target.value) || 1) })} />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="از تاریخ">{(p) => <JalaliDateInput {...p} value={draft.from} onChange={(from) => set({ from })} />}</Field>
              <Field label="تا تاریخ">{(p) => <JalaliDateInput {...p} value={draft.to} onChange={(to) => set({ to })} />}</Field>
            </div>
            <fieldset className="sm:col-span-2 lg:col-span-3">
              <legend className="mb-2 text-sm font-medium">برای کدام گروه‌ها</legend>
              <p className="mb-2 text-xs text-muted-foreground">هیچ‌کدام انتخاب نشود یعنی همه‌ی گروه‌ها.</p>
              <div className="flex flex-wrap gap-2">
                {(tickets.data ?? []).map((t) => {
                  const on = draft.ticketIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ ticketIds: on ? draft.ticketIds.filter((x) => x !== t.id) : [...draft.ticketIds, t.id] })}
                      className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm ring-1 transition-colors ${on ? "bg-primary text-on-primary ring-primary" : "bg-card text-muted-foreground ring-border hover:text-foreground"}`}
                    >
                      {on && <Check aria-hidden className="size-3.5" />}
                      {t.title}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <Checkbox label="فعال" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />
          </div>
          <div className="mt-4 flex items-center gap-2">
            <Button loading={save.isPending} disabled={draft.code.trim().length < 3} onClick={() => save.mutate(draft)}>
              <Check aria-hidden className="size-4" />
              ذخیره کد
            </Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              <X aria-hidden className="size-4" />
              انصراف
            </Button>
          </div>
        </div>
      )}

      {!rows.length && !draft ? (
        <p className="rounded-xl bg-muted/50 p-6 text-center text-sm text-muted-foreground">کد تخفیفی تعریف نشده است.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {rows.map((d) => (
            <li key={d.id} className={`flex flex-wrap items-center gap-3 rounded-xl p-3 ring-1 ${d.active ? "bg-card ring-border" : "bg-muted/30 ring-border/60"}`}>
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-gold-bright/15 text-gold-strong">
                {d.kind === "percent" ? <Percent className="size-4" /> : <Tag className="size-4" />}
              </span>
              <code dir="ltr" className="rounded-md bg-muted px-2 py-1 font-mono text-sm font-bold">
                {d.code}
              </code>
              <span className="text-sm font-semibold">{d.kind === "percent" ? `${toFaDigits(String(d.value))}٪` : fmtRial(d.value)}</span>
              <span className="text-sm text-muted-foreground">
                استفاده‌شده: {fmtNum(d.usedCount)}
                {d.maxUses !== null && ` از ${fmtNum(d.maxUses)}`}
              </span>
              {!d.active && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">غیرفعال</span>}
              <div className="ms-auto flex items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => setDraft(discountDraft(d))}>
                  ویرایش
                </Button>
                {d.active && (
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => disable.mutate(d.id)}>
                    غیرفعال
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
