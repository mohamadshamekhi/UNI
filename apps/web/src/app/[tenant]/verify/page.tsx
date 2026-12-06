"use client";

import { useMutation } from "@tanstack/react-query";
import { BadgeCheck, CircleAlert, ScanLine, ShieldX } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtDate } from "@uni/shared/format";
import type { CertificateVerification } from "@uni/shared/types";

/** EVT-13 — the public check: type a tracking code and see whether the certificate is real. */
export default function VerifyPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const params = useSearchParams();
  const [code, setCode] = useState(params.get("code") ?? "");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CertificateVerification | null>(null);

  const check = useMutation({
    mutationFn: (value: string) => api<CertificateVerification>(`/v1/certificates/verify/${encodeURIComponent(value.trim())}`, { tenant }),
    onSuccess: (r) => {
      setError(null);
      setResult(r);
    },
    onError: (e) => {
      setResult(null);
      setError(errorMessage(e));
    },
  });

  const start = params.get("code");
  useEffect(() => {
    if (start && start.trim().length >= 5) check.mutate(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim().length >= 5) check.mutate(code);
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-extrabold">استعلام اصالت گواهی</h1>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">کد رهگیری چاپ‌شده روی گواهی را وارد کنید تا مشخصات آن را ببینید.</p>

      <form onSubmit={submit} className="mt-6 flex flex-wrap items-end gap-3">
        <label className="grow">
          <span className="mb-1.5 block text-sm font-medium">کد رهگیری</span>
          <div className="relative">
            <ScanLine aria-hidden className="pointer-events-none absolute top-1/2 start-3 size-5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              dir="ltr"
              placeholder="ABC-DEF-123"
              className="h-12 w-full rounded-xl border border-border bg-card ps-11 pe-3 text-center font-mono text-lg tracking-widest outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </div>
        </label>
        <button type="submit" disabled={code.trim().length < 5 || check.isPending} className="h-12 rounded-xl bg-primary px-6 text-sm font-semibold text-on-primary disabled:opacity-60">
          {check.isPending ? "در حال بررسی…" : "استعلام"}
        </button>
      </form>

      {error ? (
        <p role="alert" className="mt-6 rounded-xl bg-danger/10 p-4 text-sm text-danger">
          {error}
        </p>
      ) : null}

      {result && !result.found ? (
        <div role="status" className="mt-6 flex items-start gap-3 rounded-2xl border border-border bg-card p-5">
          <CircleAlert aria-hidden className="size-6 shrink-0 text-amber-500" />
          <div>
            <p className="font-bold">گواهی‌ای با این کد پیدا نشد.</p>
            <p className="mt-1 text-sm leading-7 text-muted-foreground">کد را دوباره بررسی کنید؛ خط تیره‌ها را هم وارد کنید.</p>
          </div>
        </div>
      ) : null}

      {result?.found ? (
        <div role="status" className="mt-6 overflow-hidden rounded-2xl border border-border bg-card">
          <div className={`flex items-center gap-3 p-5 ${result.valid ? "bg-success/10" : "bg-danger/10"}`}>
            {result.valid ? <BadgeCheck aria-hidden className="size-7 text-success" /> : <ShieldX aria-hidden className="size-7 text-danger" />}
            <p className="font-extrabold">{result.valid ? "این گواهی معتبر است." : "این گواهی باطل شده است."}</p>
          </div>
          <dl className="grid gap-3 p-5 sm:grid-cols-2">
            <Row label="دارنده" value={result.fullName} />
            <Row label="نوع گواهی" value={result.role ? `${result.kindLabel} (${result.role})` : result.kindLabel} />
            <Row label="عنوان" value={result.title} />
            <Row label="همایش" value={result.event?.title ?? "—"} />
            <Row label="برگزارکننده" value={result.event?.organizer ?? result.university ?? "—"} />
            <Row label="تاریخ صدور" value={fmtDate(result.issuedAt)} />
            {result.revokedAt ? <Row label="تاریخ ابطال" value={fmtDate(result.revokedAt)} /> : null}
            <Row label="کد رهگیری" value={result.code} mono />
          </dl>
        </div>
      ) : null}
    </main>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 font-semibold ${mono ? "font-mono" : ""}`} dir={mono ? "ltr" : undefined}>
        {value}
      </dd>
    </div>
  );
}
