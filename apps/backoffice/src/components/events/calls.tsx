"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, CircleDollarSign, ExternalLink, Megaphone, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { Fragment, useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtDateTime, fmtNum, fmtRial, toFaDigits } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@uni/shared/ui/field";
import { Card, Table, Td, Th } from "@uni/shared/ui/layout";
import { QueryView } from "@uni/shared/ui/states";
import { useToast } from "@uni/shared/ui/toast";
import type { ApplicationRow, ApplicationStatus, EventCallKind, EventCallRow, FormFieldDef } from "@uni/shared/types";
import { DateTimeInput } from "@/components/news/date-time";
import { FormBuilder } from "@/components/workflow/step-editor";

/**
 * EVT-16 — the calls of a conference from the organiser's side: open them, and work through
 * what people sent in.
 */

const KINDS: [EventCallKind, string][] = [
  ["sponsor", "حمایت مالی"],
  ["booth", "غرفه نمایشگاه"],
  ["workshop", "پیشنهاد کارگاه"],
  ["committee", "عضویت در کمیته داوری"],
  ["media", "رسانه و پوشش خبری"],
  ["other", "سایر"],
];

const STATUS: Record<ApplicationStatus, { label: string; tone: string }> = {
  submitted: { label: "در نوبت بررسی", tone: "bg-muted text-muted-foreground" },
  needs_fix: { label: "بازگشت برای اصلاح", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  approved: { label: "تأیید شده", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  awaiting_payment: { label: "در انتظار پرداخت", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-400" },
  paid: { label: "پرداخت شده", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  rejected: { label: "رد شده", tone: "bg-rose-500/15 text-rose-700 dark:text-rose-400" },
  cancelled: { label: "لغو شده", tone: "bg-muted text-muted-foreground" },
};

const kindLabel = (k: EventCallKind) => KINDS.find(([v]) => v === k)?.[1] ?? k;

type Draft = {
  kind: EventCallKind;
  title: string;
  description: string;
  feeAmount: string;
  opensAt: string | null;
  closesAt: string | null;
  capacity: string;
  asksOrg: boolean;
  active: boolean;
  form: FormFieldDef[];
};

const blank = (): Draft => ({ kind: "sponsor", title: "", description: "", feeAmount: "", opensAt: null, closesAt: null, capacity: "", asksOrg: true, active: true, form: [] });

const draftOf = (c: EventCallRow): Draft => ({
  kind: c.kind,
  title: c.title,
  description: c.description ?? "",
  feeAmount: c.feeAmount === null ? "" : String(c.feeAmount),
  opensAt: c.opensAt,
  closesAt: c.closesAt,
  capacity: c.capacity === null ? "" : String(c.capacity),
  asksOrg: c.asksOrg,
  active: c.active,
  form: (c.form ?? []) as FormFieldDef[],
});

export function Calls({ slug, eventId, portalUrl }: { slug: string; eventId: string; portalUrl: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const key = ["event-calls", slug, eventId];
  const calls = useQuery({ queryKey: key, queryFn: () => api<EventCallRow[]>(`/v1/admin/events/${eventId}/calls`, { tenant: slug }) });
  const [editing, setEditing] = useState<string | "new" | null>(null);

  const save = useMutation({
    mutationFn: ({ id, draft }: { id?: string; draft: Draft }) =>
      api(`/v1/admin/events/${eventId}/calls${id ? `/${id}` : ""}`, {
        method: id ? "PATCH" : "POST",
        tenant: slug,
        body: {
          kind: draft.kind,
          title: draft.title.trim(),
          description: draft.description.trim() || null,
          form: draft.form,
          feeAmount: draft.feeAmount ? Number(draft.feeAmount) : null,
          opensAt: draft.opensAt,
          closesAt: draft.closesAt,
          capacity: draft.capacity ? Number(draft.capacity) : null,
          asksOrg: draft.asksOrg,
          active: draft.active,
          sort: 0,
        },
      }),
    onSuccess: async () => {
      toast("فراخوان ذخیره شد.");
      setEditing(null);
      await qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/v1/admin/events/${eventId}/calls/${id}`, { method: "DELETE", tenant: slug }),
    onSuccess: async () => {
      toast("فراخوان حذف شد.");
      await qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  return (
    <div className="grid gap-5">
      <Card
        title="فراخوان‌ها"
        guide="برای حمایت مالی، غرفه، پیشنهاد کارگاه یا عضویت در کمیته داوری یک فراخوان باز کنید؛ هر فراخوان پرسش‌های خودش را دارد و اگر مبلغ بگذارید، پس از تأیید برای متقاضی لینک پرداخت ساخته می‌شود."
        actions={
          <div className="flex gap-2">
            <a href={`${portalUrl}/${slug}/events/${eventId}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:bg-muted">
              <ExternalLink className="size-4" aria-hidden />
              صفحه همایش
            </a>
            <Button size="sm" variant="secondary" onClick={() => setEditing(editing === "new" ? null : "new")}>
              <Plus className="size-4" aria-hidden />
              فراخوان تازه
            </Button>
          </div>
        }
      >
        <div className="grid gap-3 p-5">
          {editing === "new" ? <CallForm draft={blank()} saving={save.isPending} onCancel={() => setEditing(null)} onSave={(draft) => save.mutate({ draft })} /> : null}
          <QueryView query={calls} isEmpty={(d) => d.length === 0 && editing !== "new"} empty={<p className="text-sm text-muted-foreground">هنوز فراخوانی باز نشده است.</p>}>
            {(rows) => (
              <div className="grid gap-3">
                {rows.map((c) =>
                  editing === c.id ? (
                    <CallForm key={c.id} draft={draftOf(c)} saving={save.isPending} onCancel={() => setEditing(null)} onSave={(draft) => save.mutate({ id: c.id, draft })} />
                  ) : (
                    <div key={c.id} className="flex flex-wrap items-start gap-3 rounded-xl border border-border p-4">
                      <Megaphone className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{c.title}</span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{kindLabel(c.kind)}</span>
                          {c.open ? null : <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">بسته</span>}
                        </div>
                        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span>{c.feeAmount ? fmtRial(c.feeAmount) : "رایگان"}</span>
                          {c.capacity ? <span>ظرفیت {toFaDigits(String(c.capacity))} (تأییدشده: {fmtNum(c.approved)})</span> : null}
                          <span>{fmtNum(c.count)} درخواست</span>
                          {c.closesAt ? <span>مهلت {fmtDateTime(c.closesAt)}</span> : null}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setEditing(c.id)}>
                          ویرایش
                        </Button>
                        <Button size="sm" variant="danger" disabled={c.count > 0} onClick={() => remove.mutate(c.id)} aria-label={`حذف ${c.title}`}>
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}
          </QueryView>
        </div>
      </Card>

      <Applications slug={slug} eventId={eventId} calls={calls.data ?? []} />
    </div>
  );
}

function CallForm({ draft: initial, saving, onSave, onCancel }: { draft: Draft; saving: boolean; onSave: (d: Draft) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const ok = draft.title.trim().length >= 2;
  return (
    <form
      className="grid gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSave(draft);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="نوع فراخوان">
          {(p) => (
            <Select {...p} value={draft.kind} onChange={(e) => set({ kind: e.target.value as EventCallKind, asksOrg: ["sponsor", "booth", "media"].includes(e.target.value) })}>
              {KINDS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="عنوان" required>{(p) => <Input {...p} value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="حمایت مالی از همایش" />}</Field>
        <Field label="مبلغ (ریال)" hint="خالی یعنی رایگان. پس از تأیید، لینک پرداخت برای متقاضی ساخته می‌شود.">
          {(p) => <Input {...p} type="number" min={0} dir="ltr" value={draft.feeAmount} onChange={(e) => set({ feeAmount: e.target.value })} />}
        </Field>
        <Field label="ظرفیت" hint="حداکثر تعداد درخواست تأییدشده؛ خالی یعنی بی‌نهایت.">
          {(p) => <Input {...p} type="number" min={1} dir="ltr" value={draft.capacity} onChange={(e) => set({ capacity: e.target.value })} />}
        </Field>
        <Field label="باز شدن از">{(p) => <DateTimeInput id={p.id} value={draft.opensAt} onChange={(opensAt) => set({ opensAt })} />}</Field>
        <Field label="مهلت">{(p) => <DateTimeInput id={p.id} value={draft.closesAt} onChange={(closesAt) => set({ closesAt })} />}</Field>
      </div>
      <Field label="توضیح فراخوان">{(p) => <Textarea {...p} rows={3} value={draft.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
      <FormBuilder
        fields={draft.form}
        onChange={(form) => set({ form })}
        roles={[]}
        title="پرسش‌های این فراخوان"
        empty="پرسش اضافه‌ای لازم نیست؛ نام و راه تماس از حساب متقاضی برداشته می‌شود."
        allowInternal={false}
      />
      <Checkbox label="نام سازمان یا شرکت پرسیده شود" description="برای حمایت مالی و غرفه لازم است." checked={draft.asksOrg} onChange={(e) => set({ asksOrg: e.target.checked })} />
      <Checkbox label="این فراخوان باز باشد" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={saving} disabled={!ok}>
          ذخیره‌ی فراخوان
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          انصراف
        </Button>
      </div>
    </form>
  );
}

function Applications({ slug, eventId, calls }: { slug: string; eventId: string; calls: EventCallRow[] }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [callId, setCallId] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const key = ["event-applications", slug, eventId, callId, status];
  const q = useQuery({
    queryKey: key,
    queryFn: () =>
      api<ApplicationRow[]>(`/v1/admin/events/${eventId}/applications`, { tenant: slug, query: { ...(callId ? { callId } : {}), ...(status ? { status } : {}) } }),
  });

  const decide = useMutation({
    mutationFn: ({ id, action, note, amount }: { id: string; action: "approve" | "reject" | "needs_fix"; note?: string; amount?: number }) =>
      api(`/v1/admin/applications/${id}/decision`, { method: "POST", tenant: slug, body: { action, note: note || null, ...(amount ? { amount } : {}) } }),
    onSuccess: async () => {
      toast("نتیجه ثبت شد.");
      setOpen(null);
      await qc.invalidateQueries({ queryKey: ["event-applications", slug, eventId] });
      await qc.invalidateQueries({ queryKey: ["event-calls", slug, eventId] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  return (
    <Card
      title="درخواست‌های رسیده"
      actions={
        <div className="flex flex-wrap gap-2">
          <Select aria-label="فراخوان" value={callId} onChange={(e) => setCallId(e.target.value)} className="h-9 w-48">
            <option value="">همه فراخوان‌ها</option>
            {calls.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
          <Select aria-label="وضعیت" value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 w-40">
            <option value="">همه وضعیت‌ها</option>
            {(Object.keys(STATUS) as ApplicationStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS[s].label}
              </option>
            ))}
          </Select>
        </div>
      }
    >
      <QueryView query={q} isEmpty={(d) => d.length === 0} empty={<p className="p-5 text-sm text-muted-foreground">درخواستی با این فیلتر وجود ندارد.</p>}>
        {(rows) => (
          <div className="p-5">
            <Table caption="درخواست‌های فراخوان‌های این همایش">
              <thead>
                <tr>
                  <Th>متقاضی</Th>
                  <Th>فراخوان</Th>
                  <Th>وضعیت</Th>
                  <Th>مبلغ</Th>
                  <Th>تاریخ</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <Fragment key={a.id}>
                    <tr>
                      <Td>
                        <span className="block font-medium">{a.orgName || a.applicant || "—"}</span>
                        <span className="block text-xs text-muted-foreground">
                          {a.contactName || a.applicant} {a.mobile ? `— ${toFaDigits(a.mobile)}` : ""}
                        </span>
                        <span className="block font-mono text-xs text-muted-foreground" dir="ltr">
                          {a.code}
                        </span>
                      </Td>
                      <Td>{a.callTitle}</Td>
                      <Td>
                        <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS[a.status].tone}`}>{STATUS[a.status].label}</span>
                      </Td>
                      <Td>{a.amount ? fmtRial(a.amount) : "—"}</Td>
                      <Td>{fmtDateTime(a.createdAt)}</Td>
                      <Td>
                        <Button size="sm" variant="ghost" onClick={() => setOpen(open === a.id ? null : a.id)}>
                          {open === a.id ? "بستن" : "بررسی"}
                        </Button>
                      </Td>
                    </tr>
                    {open === a.id ? (
                      <tr>
                        <Td className="bg-muted/40" >
                          <Review application={a} pending={decide.isPending} onDecide={(action, note, amount) => decide.mutate({ id: a.id, action, note, amount })} />
                        </Td>
                        <Td className="bg-muted/40" />
                        <Td className="bg-muted/40" />
                        <Td className="bg-muted/40" />
                        <Td className="bg-muted/40" />
                        <Td className="bg-muted/40" />
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </QueryView>
    </Card>
  );
}

function Review({
  application: a,
  pending,
  onDecide,
}: {
  application: ApplicationRow;
  pending: boolean;
  onDecide: (action: "approve" | "reject" | "needs_fix", note: string, amount?: number) => void;
}) {
  const [note, setNote] = useState(a.note ?? "");
  const [amount, setAmount] = useState(a.amount ? String(a.amount) : "");
  const answers = Object.entries(a.answers ?? {});
  const done = a.status === "paid" || a.status === "cancelled";
  return (
    <div className="grid gap-3 py-2">
      {a.orgName ? (
        <p className="flex items-center gap-1.5 text-sm">
          <Building2 className="size-4 text-muted-foreground" aria-hidden />
          {a.orgName}
        </p>
      ) : null}
      {a.contactPhone || a.contactEmail ? (
        <p className="text-xs text-muted-foreground" dir="ltr">
          {[a.contactPhone, a.contactEmail].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      {answers.length ? (
        <dl className="grid gap-1 text-sm">
          {answers.map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="text-muted-foreground">{k}:</dt>
              <dd>{String(v)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <Field label="پاسخ به متقاضی" hint="این متن برای متقاضی نمایش داده می‌شود.">
        {(p) => <Textarea {...p} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <Field label="مبلغ توافقی (ریال)" hint="خالی یعنی همان مبلغ فراخوان.">
        {(p) => <Input {...p} type="number" min={0} dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={pending} disabled={done} onClick={() => onDecide("approve", note, amount ? Number(amount) : undefined)}>
          <Check className="size-4" aria-hidden />
          {a.amount || amount ? "تأیید و ساخت لینک پرداخت" : "تأیید"}
        </Button>
        <Button size="sm" variant="secondary" disabled={done || pending} onClick={() => onDecide("needs_fix", note)}>
          <RotateCcw className="size-4" aria-hidden />
          بازگشت برای اصلاح
        </Button>
        <Button size="sm" variant="danger" disabled={done || pending} onClick={() => onDecide("reject", note)}>
          <X className="size-4" aria-hidden />
          رد درخواست
        </Button>
        {a.paymentRequestId ? (
          <span className="inline-flex items-center gap-1.5 self-center text-xs text-muted-foreground">
            <CircleDollarSign className="size-4" aria-hidden />
            لینک پرداخت ساخته شده است.
          </span>
        ) : null}
      </div>
    </div>
  );
}
