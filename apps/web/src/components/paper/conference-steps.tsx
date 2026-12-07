"use client";

import { Check, CreditCard, FileCheck2, Ticket } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtDate, fmtRial } from "@uni/shared/format";
import { PRESENTATION } from "@uni/shared/labels";
import { Button } from "@uni/shared/ui/button";
import type { ConferenceInfo, ConferenceStage } from "@uni/shared/types";
import { ManuscriptUpload } from "./manuscript-upload";

/**
 * After a conference accepts a paper: the event's remaining steps as a stepper, with the author's
 * action for the current one (upload the final version, pay the fee).
 */
export function ConferenceSteps({ tenant, paperId, c, onChange }: { tenant: string; paperId: string; c: ConferenceInfo; onChange: () => void }) {
  const [file, setFile] = useState<{ id: string; name: string; size: number } | null>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!c.stage) return null;
  const flow = c.flow;
  const steps: { key: ConferenceStage; label: string; icon: typeof Check }[] = [
    ...(flow?.finalVersion.enabled ? [{ key: "awaiting_final" as const, label: "نسخه نهایی", icon: FileCheck2 }] : []),
    ...(flow?.fee.enabled ? [{ key: "awaiting_payment" as const, label: "پرداخت هزینه", icon: CreditCard }] : []),
    { key: "confirmed", label: "قطعی در همایش", icon: Ticket },
  ];
  const current = steps.findIndex((s) => s.key === c.stage);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="conf-steps" className="rounded-3xl border border-primary/30 bg-card p-6 sm:p-8">
      <h2 id="conf-steps" className="font-bold">مراحل همایش «{c.title}»</h2>
      {c.presentation && <p className="mt-1 text-sm text-muted-foreground">نوع ارائه: <span className="font-semibold text-foreground">{PRESENTATION[c.presentation]}</span></p>}
      <ol className="mt-5 flex flex-wrap items-center gap-2" aria-label="پیشرفت">
        {steps.map((s, i) => {
          const done = i < current || c.stage === "confirmed";
          const active = i === current && c.stage !== "confirmed";
          return (
            <li key={s.key} aria-current={active ? "step" : undefined} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden className={`h-px w-6 ${done || active ? "bg-primary" : "bg-border"}`} />}
              <span className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm ${done ? "border-success/40 bg-success-bg text-success" : active ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border text-muted-foreground"}`}>
                {done ? <Check aria-hidden className="size-4" /> : <s.icon aria-hidden className="size-4" />}
                {s.label}
                <span className="sr-only">{done ? " (انجام شد)" : active ? " (مرحله فعلی)" : ""}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {c.stage === "awaiting_final" && (
        <div className="mt-6 flex flex-col gap-3">
          <p className="text-sm leading-7">
            نسخه نهایی آماده چاپ را بارگذاری کنید{c.finalDueAt && <> — مهلت: <span className="font-semibold">{fmtDate(c.finalDueAt)}</span></>}.
          </p>
          <ManuscriptUpload tenant={tenant} value={file} onChange={setFile} blind={false} label="نسخه نهایی" />
          <Button className="self-start" disabled={!file} loading={busy} onClick={() => void run(() => api(`/v1/papers/${paperId}/final`, { method: "POST", tenant, body: { fileId: file!.id } }))}>
            ارسال نسخه نهایی
          </Button>
        </div>
      )}
      {c.stage === "awaiting_payment" && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <p className="text-sm leading-7">هزینه مقاله: <span className="font-semibold">{fmtRial(flow?.fee.amount)}</span></p>
          {c.feeRequestId ? (
            <Link href={`/${tenant}/payments/${c.feeRequestId}`} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">
              <CreditCard aria-hidden className="size-4" />
              پرداخت هزینه مقاله
            </Link>
          ) : (
            <Button loading={busy} onClick={() => void run(async () => {
              const r = await api<{ paymentId: string }>(`/v1/papers/${paperId}/fee`, { method: "POST", tenant });
              router.push(`/${tenant}/payments/${r.paymentId}`);
            })}>
              ایجاد درخواست پرداخت
            </Button>
          )}
        </div>
      )}
      {c.stage === "confirmed" && (
        <p role="status" className="mt-6 rounded-2xl bg-success-bg p-4 text-sm leading-7">
          همه مراحل انجام شد و مقاله شما در همایش قطعی است.
          {c.registered && (
            <>
              {" "}در رویداد هم ثبت‌نام شدید؛ <Link href={`/${tenant}/events/${c.id}`} className="font-semibold underline">صفحه رویداد</Link>.
            </>
          )}
        </p>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    </section>
  );
}
