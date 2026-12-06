"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "@uni/shared/api";
import { BadgeCard, BadgeSheet } from "@uni/shared/ui/badge-card";
import { QueryView } from "@uni/shared/ui/states";
import type { EventBadge } from "@uni/shared/types";

/** EVT-12 — my entry badge for a conference, mine and my companions', ready to print or show. */
export default function MyBadgePage() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const q = useQuery({ queryKey: ["event-badge", tenant, id], queryFn: () => api<EventBadge>(`/v1/events/${id}/badge`, { tenant }) });

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 print:p-0">
      <header data-print-hide className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href={`/${tenant}/events/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowRight aria-hidden className="size-4" />
            بازگشت به صفحه همایش
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold">کارت ورود</h1>
          <p className="mt-1 text-sm leading-7 text-muted-foreground">
            این کارت را چاپ کنید یا همین صفحه را دم در نشان دهید؛ کد QR آن در ورودی، کارگاه‌ها و پذیرایی خوانده می‌شود.
          </p>
        </div>
        <button type="button" onClick={() => window.print()} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">
          <Printer aria-hidden className="size-4" />
          چاپ کارت
        </button>
      </header>

      <QueryView query={q}>
        {(b) => {
          const days = new Map(b.days.map((d) => [d.id, d.title]));
          return (
            <BadgeSheet>
              {b.people.map((p) => (
                <BadgeCard key={p.id} person={p} event={b.event} dayTitle={(d) => (d ? (days.get(d) ?? null) : null)} />
              ))}
            </BadgeSheet>
          );
        }}
      </QueryView>
    </main>
  );
}
