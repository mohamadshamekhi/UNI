"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Clock, Handshake, Megaphone, Presentation, Store, Users, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError, errorMessage } from "@uni/shared/api";
import { fmtDateTime, fmtRial } from "@uni/shared/format";
import type { Tone } from "@uni/shared/labels";
import { Badge } from "@uni/shared/ui/badge";
import { Button } from "@uni/shared/ui/button";
import { Field, Input } from "@uni/shared/ui/field";
import { FormFields, fileIds, type FormValues } from "@uni/shared/ui/form-fields";
import { QueryView } from "@uni/shared/ui/states";
import { useToast } from "@uni/shared/ui/toast";
import type { ApplicationStatus, EventCallKind, EventDetail, FormFieldDef, PublicCall } from "@uni/shared/types";
import { useSession } from "@/lib/tenant";

/** EVT-16 — the calls of a conference (sponsors, booths, workshops, committee), as a visitor answers them. */

const KIND: Record<EventCallKind, { label: string; icon: LucideIcon }> = {
  sponsor: { label: "حمایت مالی", icon: Handshake },
  booth: { label: "غرفه نمایشگاه", icon: Store },
  workshop: { label: "پیشنهاد کارگاه", icon: Presentation },
  committee: { label: "کمیته داوری", icon: Users },
  media: { label: "رسانه و پوشش خبری", icon: Megaphone },
  other: { label: "سایر", icon: Sparkles },
};

const STATUS: Record<ApplicationStatus, { label: string; tone: Tone }> = {
  submitted: { label: "در نوبت بررسی", tone: "info" },
  needs_fix: { label: "بازگشت برای اصلاح", tone: "warning" },
  approved: { label: "تأیید شده", tone: "success" },
  awaiting_payment: { label: "در انتظار پرداخت", tone: "warning" },
  paid: { label: "پرداخت شده", tone: "success" },
  rejected: { label: "رد شده", tone: "danger" },
  cancelled: { label: "لغو شده", tone: "neutral" },
};

export default function CallsPage() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const session = useSession();
  const viewer = session.data?.id ?? "anon";
  const ev = useQuery({
    queryKey: ["event", tenant, id, viewer],
    queryFn: () => api<EventDetail>(`/v1/events/${id}`, { tenant, public: true }),
    enabled: !session.isPending,
  });
  const q = useQuery({
    queryKey: ["event-calls", tenant, id, viewer],
    queryFn: () => api<PublicCall[]>(`/v1/events/${id}/calls`, { tenant, public: true }),
    enabled: !session.isPending,
  });

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <Link href={`/${tenant}/events/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowRight aria-hidden className="size-4" />
        بازگشت به صفحه همایش
      </Link>
      <header className="mt-3">
        {ev.data && <p className="text-xs font-semibold text-primary">{ev.data.title}</p>}
        <h1 className="mt-1 text-2xl font-extrabold">فراخوان‌های همایش</h1>
        <p className="mt-1 text-sm leading-7 text-muted-foreground">برای حمایت، غرفه، ارائه کارگاه یا همکاری با همایش، فراخوان مربوط را انتخاب و درخواست خود را ثبت کنید.</p>
      </header>

      <QueryView query={q} isEmpty={(d) => d.length === 0} empty={<p className="mt-10 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">در حال حاضر فراخوان بازی برای این همایش وجود ندارد.</p>}>
        {(calls) => (
          <ul className="mt-6 grid gap-5">
            {calls.map((c) => (
              <li key={c.id}>
                <CallCard c={c} tenant={tenant} eventId={id} signedIn={!!session.data} />
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </main>
  );
}

function CallCard({ c, tenant, eventId, signedIn }: { c: PublicCall; tenant: string; eventId: string; signedIn: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [values, setValues] = useState<FormValues>({});
  const [contact, setContact] = useState({ orgName: "", contactName: "", contactPhone: "", contactEmail: "" });
  const form = c.form as FormFieldDef[];
  const kind = KIND[c.kind];
  const Icon = kind.icon;
  const mine = c.mine;
  const canApply = !mine || mine.status === "needs_fix";
  const refresh = () => qc.invalidateQueries({ queryKey: ["event-calls", tenant, eventId] });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const files = form.filter((f) => f.type === "file").flatMap((f) => fileIds(values[f.key]));
      const opt = (s: string) => s.trim() || undefined;
      await api(`/v1/calls/${c.id}/applications`, {
        method: "POST",
        tenant,
        body: {
          orgName: c.asksOrg ? opt(contact.orgName) : undefined,
          contactName: opt(contact.contactName),
          contactPhone: opt(contact.contactPhone),
          contactEmail: opt(contact.contactEmail),
          answers: values,
          files,
        },
      });
      toast("درخواست شما ثبت شد");
      setOpen(false);
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.details?.fields && typeof err.details.fields === "object") setFieldErrors(err.details.fields as Record<string, string>);
      else if (err instanceof ApiError && typeof err.details?.field === "string") setFieldErrors({ [err.details.field]: "این مورد را درست وارد کنید" });
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  const cancel = async () => {
    if (!mine || !window.confirm("درخواست شما لغو شود؟")) return;
    setPending(true);
    try {
      await api(`/v1/applications/${mine.id}/cancel`, { method: "POST", tenant });
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  const set = (k: keyof typeof contact) => (e: { target: { value: string } }) => setContact((s) => ({ ...s, [k]: e.target.value }));

  return (
    <article className="rounded-[1.5rem] border border-border/70 bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-start gap-4">
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Icon className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-primary">{kind.label}</p>
          <h2 className="mt-0.5 text-lg font-bold">{c.title}</h2>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-muted px-3 py-1 tabular">{c.feeAmount ? `هزینه: ${fmtRial(c.feeAmount)}` : "بدون هزینه"}</span>
            {c.closesAt && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1">
                <Clock aria-hidden className="size-3.5" />
                مهلت: <span className="tabular">{fmtDateTime(c.closesAt)}</span>
              </span>
            )}
          </div>
        </div>
      </div>
      {c.description && <p className="mt-4 text-sm leading-7 whitespace-pre-line text-muted-foreground">{c.description}</p>}

      {mine && (
        <div className="mt-5 grid gap-3 rounded-2xl bg-muted/50 p-4 ring-1 ring-border/60">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Badge tone={STATUS[mine.status].tone}>{STATUS[mine.status].label}</Badge>
            <span className="text-muted-foreground">
              کد پیگیری: <span dir="ltr" className="font-mono font-bold text-foreground">{mine.code}</span>
            </span>
          </div>
          {mine.note && <p className="text-sm leading-7">پیام برگزارکننده: {mine.note}</p>}
          {mine.status === "awaiting_payment" && mine.paymentId && (
            <Link href={`/${tenant}/payments/${mine.paymentId}`} className="inline-flex h-11 w-fit items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">
              پرداخت {fmtRial(mine.amount)}
            </Link>
          )}
          {mine.status === "submitted" && <p className="text-sm text-muted-foreground">نتیجه بررسی از طریق پیام به شما اعلام می‌شود.</p>}
          {!["paid", "cancelled", "rejected"].includes(mine.status) && (
            <Button variant="secondary" className="w-fit" loading={pending} onClick={() => void cancel()}>
              لغو درخواست
            </Button>
          )}
        </div>
      )}

      {canApply &&
        (!signedIn ? (
          <Link
            href={`/${tenant}/login?next=${encodeURIComponent(`/${tenant}/events/${eventId}/calls`)}`}
            className="mt-5 inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary"
          >
            برای ثبت درخواست وارد شوید
          </Link>
        ) : !open ? (
          <Button className="mt-5" onClick={() => setOpen(true)}>
            {mine?.status === "needs_fix" ? "اصلاح و ارسال دوباره" : "ثبت درخواست"}
          </Button>
        ) : (
          <form onSubmit={submit} className="mt-5 grid gap-4 border-t border-border pt-5" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              {c.asksOrg && (
                <Field label="نام سازمان / شرکت" required error={fieldErrors.orgName} className="sm:col-span-2">
                  {(p) => <Input {...p} value={contact.orgName} onChange={set("orgName")} autoComplete="organization" />}
                </Field>
              )}
              <Field label="نام رابط" error={fieldErrors.contactName}>
                {(p) => <Input {...p} value={contact.contactName} onChange={set("contactName")} autoComplete="name" />}
              </Field>
              <Field label="تلفن رابط" error={fieldErrors.contactPhone}>
                {(p) => <Input {...p} dir="ltr" inputMode="tel" value={contact.contactPhone} onChange={set("contactPhone")} autoComplete="tel" />}
              </Field>
              <Field label="ایمیل رابط" error={fieldErrors.contactEmail} className="sm:col-span-2">
                {(p) => <Input {...p} dir="ltr" type="email" value={contact.contactEmail} onChange={set("contactEmail")} autoComplete="email" />}
              </Field>
            </div>
            {form.length > 0 && <FormFields fields={form} values={values} onChange={setValues} errors={fieldErrors} tenant={tenant} showInternal={false} />}
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" loading={pending}>
                ارسال درخواست
              </Button>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                انصراف
              </Button>
            </div>
          </form>
        ))}
    </article>
  );
}
