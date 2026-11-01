"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Inbox } from "lucide-react";
import Link from "next/link";
import { api } from "@uni/shared/api";
import { fmtDateTime } from "@uni/shared/format";
import { REVIEW_MODE } from "@uni/shared/labels";
import { PageHeader } from "@uni/shared/ui/layout";
import { EmptyState, QueryView } from "@uni/shared/ui/states";
import type { ReviewMode } from "@uni/shared/types";
import { flowSteps, type PaperFlow } from "@/components/events/paper-call";
import { useSlug } from "@/lib/hooks";

interface Row {
  id: string;
  title: string;
  starts_at: string;
  paper_deadline: string | null;
  paper_flow: PaperFlow | null;
  track_name: string | null;
  review_mode: ReviewMode | null;
  organizer_name: string | null;
  unit_name: string | null;
  updated_at: string;
}

/** University admin's queue: calls for papers waiting for approval. */
export default function PaperCallsPage() {
  const slug = useSlug();
  const q = useQuery({ queryKey: ["paper-calls", slug], queryFn: () => api<Row[]>("/v1/admin/event-paper-calls", { tenant: slug }) });
  return (
    <>
      <PageHeader eyebrow="همایش‌ها" title="تأیید فراخوان‌های مقاله" description="پیش از آن‌که همایشی مقاله بپذیرد، روند داوری و مراحل آن را بررسی و تأیید کنید." />
      <QueryView query={q} isEmpty={(d) => d.length === 0} empty={<EmptyState icon={Inbox} title="فراخوانی در انتظار تأیید نیست" />}>
        {(list) => (
          <ul className="grid gap-3">
            {list.map((c) => (
              <li key={c.id}>
                <Link href={`/t/${slug}/events/${c.id}`} className="group flex items-start gap-4 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold group-hover:text-primary">{c.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {c.organizer_name ?? "—"}
                      {c.unit_name && <> · {c.unit_name}</>} · برگزاری {fmtDateTime(c.starts_at)}
                    </p>
                    <p className="mt-2 text-sm">
                      روند: <span className="font-semibold">{c.track_name}</span>
                      {c.review_mode && <> — داوری {REVIEW_MODE[c.review_mode].label}</>}
                      {c.paper_deadline && <> · مهلت ارسال {fmtDateTime(c.paper_deadline)}</>}
                    </p>
                    <ol aria-label="مراحل" className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                      {flowSteps(c.paper_flow).map((s) => (
                        <li key={s.label} className="rounded-full bg-muted px-2.5 py-1">{s.label}</li>
                      ))}
                    </ol>
                  </div>
                  <ChevronLeft aria-hidden className="mt-1 size-5 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
