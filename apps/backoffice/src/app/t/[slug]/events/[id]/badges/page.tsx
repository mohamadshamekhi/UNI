"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@uni/shared/api";
import { fmtNum } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { BadgeCard, BadgeSheet } from "@uni/shared/ui/badge-card";
import { QueryView } from "@uni/shared/ui/states";
import type { EventBadgeSheet } from "@uni/shared/types";

/** EVT-12 — every badge of the conference on one sheet, four to an A4 page. */
export default function BadgesPage() {
  const { slug, id } = useParams<{ slug: string; id: string }>();
  const [only, setOnly] = useState<"all" | "participant" | "companion">("all");
  const q = useQuery({ queryKey: ["event-badges", slug, id], queryFn: () => api<EventBadgeSheet>(`/v1/admin/events/${id}/badges`, { tenant: slug }) });
  const days = useMemo(() => new Map((q.data?.days ?? []).map((d) => [d.id, d.title])), [q.data]);
  const people = (q.data?.people ?? []).filter((p) => only === "all" || p.kind === only);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 print:p-0">
      <header data-print-hide className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/t/${slug}/events/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowRight className="size-4" aria-hidden />
            بازگشت به رویداد
          </Link>
          <h1 className="mt-1 text-xl font-extrabold">کارت‌های ورود {q.data ? `(${fmtNum(people.length)})` : ""}</h1>
          <p className="text-sm text-muted-foreground">{q.data?.event.title}</p>
        </div>
        <div className="flex items-center gap-2">
          <div role="tablist" className="flex items-center gap-1 rounded-full bg-muted p-1 text-sm">
            {(["all", "participant", "companion"] as const).map((k) => (
              <button key={k} role="tab" type="button" aria-selected={only === k} onClick={() => setOnly(k)} className={`h-8 cursor-pointer rounded-full px-3 ${only === k ? "bg-card font-semibold shadow-sm" : ""}`}>
                {k === "all" ? "همه" : k === "participant" ? "شرکت‌کنندگان" : "همراهان"}
              </button>
            ))}
          </div>
          <Button onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden />
            چاپ
          </Button>
        </div>
      </header>

      <QueryView query={q} isEmpty={() => !people.length} empty={<p className="py-16 text-center text-sm text-muted-foreground">هنوز کارتی برای چاپ نیست.</p>}>
        {(data) => (
          <BadgeSheet>
            {people.map((p) => (
              <BadgeCard key={`${p.registrationId}-${p.companionId ?? "self"}`} person={p} event={data.event} dayTitle={(d) => (d ? (days.get(d) ?? null) : null)} />
            ))}
          </BadgeSheet>
        )}
      </QueryView>
    </main>
  );
}
