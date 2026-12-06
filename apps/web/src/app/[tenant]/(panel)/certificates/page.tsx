"use client";

import { useQuery } from "@tanstack/react-query";
import { Award, ExternalLink, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { api } from "@uni/shared/api";
import { fmtDate } from "@uni/shared/format";
import { QueryView } from "@uni/shared/ui/states";
import type { MyCertificate } from "@uni/shared/types";
import { useTenantSlug } from "@/lib/tenant";

/** EVT-13 — the certificates this member holds: print one, or share its tracking code. */
export default function MyCertificatesPage() {
  const slug = useTenantSlug();
  const q = useQuery({ queryKey: ["my-certificates", slug], queryFn: () => api<MyCertificate[]>("/v1/me/certificates", { tenant: slug }) });

  return (
    <section className="grid gap-5">
      <header>
        <h1 className="text-2xl font-extrabold">گواهی‌های من</h1>
        <p className="mt-1 text-sm leading-7 text-muted-foreground">گواهی‌های صادرشده برای شما و همراهانتان. هر گواهی یک کد رهگیری دارد که همه می‌توانند اصالتش را استعلام کنند.</p>
      </header>

      <QueryView query={q} isEmpty={(d) => !d.length} empty={<p className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">هنوز گواهی‌ای برای شما صادر نشده است.</p>}>
        {(rows) => (
          <ul className="grid gap-3">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-4">
                <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${c.revokedAt ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>
                  <Award aria-hidden className="size-5" />
                </span>
                <div className="min-w-0 grow">
                  <p className="truncate font-bold">{c.title}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {c.kindLabel} · {c.fullName} · صادرشده {fmtDate(c.issuedAt)}
                  </p>
                  <p className="mt-1 font-mono text-xs text-muted-foreground" dir="ltr">
                    {c.code}
                  </p>
                </div>
                {c.revokedAt ? (
                  <span className="rounded-full bg-danger/10 px-3 py-1 text-sm font-semibold text-danger">باطل شده</span>
                ) : (
                  <div className="flex items-center gap-2">
                    <Link href={`/${slug}/verify?code=${c.code}`} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-sm hover:bg-muted">
                      <ShieldCheck aria-hidden className="size-4" />
                      استعلام
                    </Link>
                    <Link href={`/${slug}/certificates/${c.code}`} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary">
                      <ExternalLink aria-hidden className="size-4" />
                      مشاهده و چاپ
                    </Link>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </section>
  );
}
