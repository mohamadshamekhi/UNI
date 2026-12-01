"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock3, FileCheck2, Mic, ReceiptText, ScanSearch, Ticket, XCircle, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtRial } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { FormDialog } from "@uni/shared/ui/dialog";
import { Field, Input, Textarea } from "@uni/shared/ui/field";
import { useToast } from "@uni/shared/ui/toast";
import { useCan, useSlug } from "@/lib/hooks";

export interface PaperFlow {
  screening: boolean;
  finalVersion: { enabled: boolean; days: number };
  fee: { enabled: boolean; amount: number | null };
  presentation: boolean;
  autoRegister: boolean;
}

export const DEFAULT_FLOW: PaperFlow = { screening: true, finalVersion: { enabled: false, days: 14 }, fee: { enabled: false, amount: null }, presentation: false, autoRegister: false };

/** Steps a conference paper goes through, in order; review and decision are always there. */
export function flowSteps(f: PaperFlow | null | undefined): { label: string; icon: LucideIcon }[] {
  const flow = f ?? DEFAULT_FLOW;
  return [
    ...(flow.screening ? [{ label: "بررسی اولیه", icon: ScanSearch }] : []),
    { label: "داوری و تصمیم", icon: FileCheck2 },
    ...(flow.presentation ? [{ label: "تعیین نوع ارائه", icon: Mic }] : []),
    ...(flow.finalVersion.enabled ? [{ label: "نسخه نهایی", icon: FileCheck2 }] : []),
    ...(flow.fee.enabled ? [{ label: `پرداخت ${fmtRial(flow.fee.amount)}`, icon: ReceiptText }] : []),
    ...(flow.autoRegister ? [{ label: "ثبت‌نام خودکار در رویداد", icon: Ticket }] : []),
  ];
}

function Toggle({ checked, onChange, title, hint, icon: Icon, children }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint: string; icon: LucideIcon; children?: React.ReactNode }) {
  return (
    <div className={`rounded-2xl border p-4 transition-colors ${checked ? "border-primary/40 bg-primary/5" : "border-border"}`}>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-semibold">
            <Icon aria-hidden className="size-4 text-primary" />
            {title}
          </span>
          <span className="mt-0.5 block text-xs leading-6 text-muted-foreground">{hint}</span>
        </span>
      </label>
      {checked && children && <div className="mt-3 ps-7">{children}</div>}
    </div>
  );
}

/** Organiser's choice of steps for papers of this call (all optional except review and decision). */
export function FlowEditor({ value: f, onChange }: { value: PaperFlow; onChange: (f: PaperFlow) => void }) {
  return (
    <fieldset className="mt-5 flex flex-col gap-3">
      <legend className="mb-2 text-sm font-semibold">مراحل مقاله‌ها</legend>
      <div className="grid gap-3 md:grid-cols-2">
        <Toggle checked={f.screening} onChange={(screening) => onChange({ ...f, screening })} icon={ScanSearch} title="بررسی اولیه" hint="پیش از داوری، مدیر بررسی مقاله را از نظر شکلی و موضوعی بررسی می‌کند." />
        <Toggle checked={f.presentation} onChange={(presentation) => onChange({ ...f, presentation })} icon={Mic} title="تعیین نوع ارائه" hint="هنگام پذیرش، نوع ارائه (شفاهی، پوستر یا فقط چاپ) انتخاب می‌شود." />
        <Toggle
          checked={f.finalVersion.enabled}
          onChange={(enabled) => onChange({ ...f, finalVersion: { ...f.finalVersion, enabled } })}
          icon={FileCheck2}
          title="نسخه نهایی"
          hint="پس از پذیرش، نویسنده نسخه آماده چاپ را بارگذاری می‌کند."
        >
          <Field label="مهلت (روز پس از پذیرش)">
            {(p) => <Input {...p} type="number" dir="ltr" min={1} max={90} value={f.finalVersion.days} onChange={(e) => onChange({ ...f, finalVersion: { ...f.finalVersion, days: Math.min(90, Math.max(1, Number(e.target.value) || 1)) } })} />}
          </Field>
        </Toggle>
        <Toggle checked={f.fee.enabled} onChange={(enabled) => onChange({ ...f, fee: { ...f.fee, enabled } })} icon={ReceiptText} title="هزینه مقاله" hint="پس از پذیرش (و نسخه نهایی)، نویسنده هزینه مقاله را آنلاین پرداخت می‌کند.">
          <Field label="مبلغ (ریال)" hint={f.fee.amount ? fmtRial(f.fee.amount) : "حداقل ۱٬۰۰۰ ریال"}>
            {(p) => <Input {...p} dir="ltr" inputMode="numeric" value={f.fee.amount ?? ""} onChange={(e) => onChange({ ...f, fee: { ...f.fee, amount: Number(e.target.value.replace(/[^\d]/g, "")) || null } })} />}
          </Field>
        </Toggle>
        <Toggle checked={f.autoRegister} onChange={(autoRegister) => onChange({ ...f, autoRegister })} icon={Ticket} title="ثبت‌نام خودکار در رویداد" hint="نویسنده مقاله قطعی‌شده خارج از ظرفیت در خود رویداد ثبت‌نام می‌شود." />
      </div>
      <ol aria-label="ترتیب مراحل" className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {flowSteps(f).map((s, i) => (
          <li key={s.label} className="inline-flex items-center gap-1.5">
            {i > 0 && <span aria-hidden>←</span>}
            <span className="rounded-full bg-muted px-2.5 py-1">{s.label}</span>
          </li>
        ))}
      </ol>
    </fieldset>
  );
}

const STATUS = {
  pending: { icon: Clock3, cls: "bg-warning-bg text-foreground", text: "در انتظار تأیید مدیر دانشگاه؛ تا تأیید، مقاله‌ای پذیرفته نمی‌شود." },
  approved: { icon: CheckCircle2, cls: "bg-success-bg text-foreground", text: "فراخوان تأیید شده است و اعضا می‌توانند مقاله بفرستند." },
  rejected: { icon: XCircle, cls: "bg-danger-bg text-foreground", text: "فراخوان رد شد؛ پس از اصلاح، دوباره برای تأیید بفرستید." },
} as const;

/** Approval state of the call, with the approver's buttons or the organiser's resubmit. */
export function CallStatus({ event }: { event: { id: string; paperCallStatus?: "none" | "pending" | "approved" | "rejected"; paperCallNote?: string | null } }) {
  const slug = useSlug();
  const can = useCan(slug);
  const qc = useQueryClient();
  const toast = useToast();
  const [deciding, setDeciding] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const st = event.paperCallStatus && event.paperCallStatus !== "none" ? STATUS[event.paperCallStatus] : null;
  if (!st) return null;
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["event-admin", slug, event.id] }), qc.invalidateQueries({ queryKey: ["paper-calls", slug] })]);
  const resubmit = async () => {
    setBusy(true);
    try {
      await api(`/v1/admin/events/${event.id}/paper-call/resubmit`, { method: "POST", tenant: slug });
      await refresh();
      toast("دوباره برای تأیید ارسال شد.");
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="status" data-guide="call-status" className={`mb-4 flex flex-wrap items-start gap-3 rounded-2xl p-4 text-sm ${st.cls}`}>
      <st.icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1 leading-7">
        <p className="font-semibold">{st.text}</p>
        {event.paperCallNote && <p className="text-muted-foreground">یادداشت مدیر: {event.paperCallNote}</p>}
      </div>
      {event.paperCallStatus === "pending" && can("event.approve_call") && (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => { setNote(""); setDeciding(true); }}>تأیید فراخوان</Button>
          <Button size="sm" variant="secondary" onClick={() => { setNote(""); setDeciding(false); }}>رد</Button>
        </div>
      )}
      {event.paperCallStatus === "rejected" && (
        <Button size="sm" variant="secondary" loading={busy} onClick={() => void resubmit()}>ارسال دوباره برای تأیید</Button>
      )}
      <FormDialog
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={deciding ? "تأیید فراخوان مقاله" : "رد فراخوان مقاله"}
        submitLabel={deciding ? "تأیید" : "رد فراخوان"}
        danger={deciding === false}
        onSubmit={async () => {
          if (deciding === false && !note.trim()) throw new Error("دلیل رد را بنویسید تا برگزارکننده بتواند اصلاح کند.");
          await api(`/v1/admin/events/${event.id}/paper-call`, { method: "POST", tenant: slug, body: { approve: deciding, note: note.trim() || undefined } });
          await refresh();
          toast(deciding ? "فراخوان تأیید شد." : "فراخوان رد شد.");
        }}
      >
        <Field label={deciding ? "یادداشت (اختیاری)" : "دلیل رد"} required={deciding === false} hint="برای برگزارکننده ارسال می‌شود.">
          {(p) => <Textarea {...p} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </FormDialog>
    </div>
  );
}
