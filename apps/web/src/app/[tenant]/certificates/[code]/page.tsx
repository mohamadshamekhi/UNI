"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "@uni/shared/api";
import { CertificatePage, CertificateSheet, backgroundUrl } from "@uni/shared/ui/certificate-sheet";
import { QueryView } from "@uni/shared/ui/states";
import type { CertificateSheet as Sheet } from "@uni/shared/types";

/** EVT-13 — one certificate of mine, laid over its design and ready to print as a PDF. */
export default function CertificatePrintPage() {
  const { tenant, code } = useParams<{ tenant: string; code: string }>();
  const q = useQuery({ queryKey: ["certificate", tenant, code], queryFn: () => api<Sheet>(`/v1/me/certificates/${code}`, { tenant }) });

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 print:p-0">
      <header data-print-hide className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href={`/${tenant}/certificates`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowRight aria-hidden className="size-4" />
            گواهی‌های من
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold">{q.data?.kindLabel ?? "گواهی"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            برای دریافت فایل PDF، «چاپ» را بزنید و مقصد را «ذخیره به‌صورت PDF» انتخاب کنید. اندازه‌ی صفحه A4 است.
          </p>
        </div>
        <button type="button" onClick={() => window.print()} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">
          <Printer aria-hidden className="size-4" />
          چاپ / ذخیره PDF
        </button>
      </header>

      <QueryView query={q}>
        {(s) =>
          s.template ? (
            <CertificatePage orientation={s.template.orientation}>
              {s.revokedAt ? <p data-print-hide className="mb-4 rounded-xl bg-danger/10 p-3 text-sm font-semibold text-danger">این گواهی باطل شده است.</p> : null}
              <div className="overflow-hidden rounded-xl border border-border shadow-sm print:rounded-none print:border-0 print:shadow-none">
                <CertificateSheet
                  orientation={s.template.orientation}
                  background={s.template.hasBackground && s.template.tenantSlug ? backgroundUrl(s.template.tenantSlug, s.template.id) : null}
                  fields={s.template.fields}
                  values={s.values}
                />
              </div>
            </CertificatePage>
          ) : (
            <p className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">قالب این گواهی در دسترس نیست؛ با دبیرخانه تماس بگیرید.</p>
          )
        }
      </QueryView>
    </main>
  );
}
