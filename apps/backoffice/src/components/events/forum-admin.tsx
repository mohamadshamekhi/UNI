"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Flag, Lock, LockOpen, MessageSquare, Pin, PinOff, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtDateTime, fmtNum, toFaDigits } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { Checkbox, Field, Select } from "@uni/shared/ui/field";
import { Card } from "@uni/shared/ui/layout";
import { useToast } from "@uni/shared/ui/toast";
import type { ForumList, ForumReportRow, ForumSummary } from "@uni/shared/types";

/**
 * EVT-14 — the forum from the organiser's side: open it, decide who may write, work through
 * what people reported, and keep the topics in order.
 */
export function ForumAdmin({ slug, eventId, event, portalUrl }: { slug: string; eventId: string; event: { forumEnabled: boolean; forumWriters: "registered" | "members" }; portalUrl: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const summary = useQuery({ queryKey: ["forum-summary", slug, eventId], queryFn: () => api<ForumSummary>(`/v1/admin/events/${eventId}/forum`, { tenant: slug }) });

  const settings = useMutation({
    mutationFn: (patch: { forumEnabled?: boolean; forumWriters?: "registered" | "members" }) => api(`/v1/admin/events/${eventId}`, { method: "PATCH", tenant: slug, body: patch }),
    onSuccess: async () => {
      toast("تنظیمات تالار گفتگو ذخیره شد.");
      await qc.invalidateQueries({ queryKey: ["forum-summary", slug, eventId] });
      await qc.invalidateQueries({ queryKey: ["event", slug, eventId] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const on = summary.data?.enabled ?? event.forumEnabled;
  const writers = summary.data?.writers ?? event.forumWriters;

  return (
    <div className="grid gap-5">
      <Card title="تالار گفتگو">
        <div className="grid gap-4 p-5">
          <Checkbox label="تالار گفتگوی این همایش باز باشد" checked={on} onChange={(e) => settings.mutate({ forumEnabled: e.target.checked })} />
          <Field label="چه کسانی می‌توانند بنویسند؟" hint="خواندن برای همه‌ی اعضای دانشگاه باز است؛ این تنظیم فقط نوشتن را محدود می‌کند.">
            {(p) => (
              <Select {...p} value={writers} disabled={!on} onChange={(e) => settings.mutate({ forumWriters: e.target.value as "registered" | "members" })} className="sm:w-72">
                <option value="registered">فقط ثبت‌نام‌شدگان همایش</option>
                <option value="members">همه‌ی اعضای دانشگاه</option>
              </Select>
            )}
          </Field>
          {on ? (
            <div className="grid gap-3 sm:grid-cols-4">
              <Stat label="موضوع‌ها" value={summary.data?.topics} icon={MessageSquare} />
              <Stat label="پاسخ‌ها" value={summary.data?.posts} icon={Check} />
              <Stat label="بی‌پاسخ" value={summary.data?.unanswered} icon={TriangleAlert} tone={summary.data?.unanswered ? "warn" : undefined} />
              <Stat label="گزارش‌های باز" value={summary.data?.openReports} icon={Flag} tone={summary.data?.openReports ? "danger" : undefined} />
            </div>
          ) : null}
          <a href={`${portalUrl}/${slug}/events/${eventId}/forum`} target="_blank" rel="noreferrer" className="inline-flex h-10 w-fit items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:bg-muted">
            <ExternalLink className="size-4" aria-hidden />
            دیدن تالار در سایت همایش
          </a>
        </div>
      </Card>

      {on ? <Reports slug={slug} eventId={eventId} /> : null}
      {on ? <Topics slug={slug} eventId={eventId} portalUrl={portalUrl} /> : null}
    </div>
  );
}

function Stat({ label, value, icon: Icon, tone }: { label: string; value?: number; icon: typeof Flag; tone?: "warn" | "danger" }) {
  return (
    <div className={`flex items-center gap-3 rounded-xl border p-3 ${tone === "danger" ? "border-danger/40 bg-danger/5" : tone === "warn" ? "border-amber-500/40 bg-amber-500/5" : "border-border"}`}>
      <Icon className={`size-5 ${tone === "danger" ? "text-danger" : tone === "warn" ? "text-amber-600" : "text-muted-foreground"}`} aria-hidden />
      <span>
        <span className="block text-lg font-extrabold">{value === undefined ? "—" : fmtNum(value)}</span>
        <span className="block text-xs text-muted-foreground">{label}</span>
      </span>
    </div>
  );
}

function Reports({ slug, eventId }: { slug: string; eventId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState<"open" | "all">("open");
  const q = useQuery({ queryKey: ["forum-reports", slug, eventId, status], queryFn: () => api<ForumReportRow[]>(`/v1/admin/events/${eventId}/forum/reports`, { tenant: slug, query: { status } }) });

  const handle = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "kept" | "removed" }) => api(`/v1/admin/forum/reports/${id}`, { method: "POST", tenant: slug, body: { action } }),
    onSuccess: async () => {
      toast("گزارش بررسی شد.");
      await qc.invalidateQueries({ queryKey: ["forum-reports", slug, eventId] });
      await qc.invalidateQueries({ queryKey: ["forum-summary", slug, eventId] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const rows = q.data ?? [];
  return (
    <Card
      title={`گزارش‌ها${rows.length ? ` (${fmtNum(rows.length)})` : ""}`}
      actions={
        <div role="tablist" className="flex items-center gap-1 rounded-full bg-muted p-1 text-sm">
          {(["open", "all"] as const).map((s) => (
            <button key={s} role="tab" type="button" aria-selected={status === s} onClick={() => setStatus(s)} className={`h-8 cursor-pointer rounded-full px-3 ${status === s ? "bg-card font-semibold shadow-sm" : ""}`}>
              {s === "open" ? "باز" : "همه"}
            </button>
          ))}
        </div>
      }
    >
      {rows.length ? (
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Flag className={`size-4 shrink-0 ${r.status === "open" ? "text-danger" : "text-muted-foreground"}`} aria-hidden />
              <span className="min-w-0 grow">
                <span className="block truncate text-sm font-semibold">{r.target}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {r.reason} · گزارش‌دهنده: {r.reporter} · {fmtDateTime(r.createdAt)}
                </span>
              </span>
              {r.status === "open" ? (
                <span className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => handle.mutate({ id: r.id, action: "kept" })}>
                    بماند
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => handle.mutate({ id: r.id, action: "removed" })}>
                    پنهان شود
                  </Button>
                </span>
              ) : (
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">{r.status === "kept" ? "تأیید شد" : "پنهان شد"}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-10 text-center text-sm text-muted-foreground">گزارشی برای بررسی نیست.</p>
      )}
    </Card>
  );
}

function Topics({ slug, eventId, portalUrl }: { slug: string; eventId: string; portalUrl: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["forum-topics-admin", slug, eventId], queryFn: () => api<ForumList>(`/v1/events/${eventId}/forum/topics`, { tenant: slug }) });

  const moderate = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, boolean> }) => api(`/v1/admin/forum/topics/${id}`, { method: "PATCH", tenant: slug, body: patch }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["forum-topics-admin", slug, eventId] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/v1/forum/topics/${id}`, { method: "DELETE", tenant: slug }),
    onSuccess: async () => {
      toast("موضوع حذف شد.");
      await qc.invalidateQueries({ queryKey: ["forum-topics-admin", slug, eventId] });
      await qc.invalidateQueries({ queryKey: ["forum-summary", slug, eventId] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const rows = q.data?.topics ?? [];
  return (
    <Card title={`موضوع‌ها${rows.length ? ` (${fmtNum(rows.length)})` : ""}`}>
      {rows.length ? (
        <ul className="divide-y divide-border">
          {rows.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span className="min-w-0 grow">
                <span className="flex items-center gap-2">
                  {t.pinned ? <Pin className="size-3.5 text-amber-500" aria-label="سنجاق‌شده" /> : null}
                  {t.locked ? <Lock className="size-3.5 text-muted-foreground" aria-label="بسته" /> : null}
                  <a href={`${portalUrl}/${slug}/events/${eventId}/forum/${t.id}`} target="_blank" rel="noreferrer" className={`truncate text-sm font-semibold hover:underline ${t.hidden ? "line-through opacity-60" : ""}`}>
                    {t.title}
                  </a>
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {t.author} · {toFaDigits(String(t.replyCount))} پاسخ · {fmtDateTime(t.lastReplyAt ?? t.createdAt)}
                </span>
              </span>
              <span className="flex items-center gap-1">
                <IconButton label={t.pinned ? "برداشتن سنجاق" : "سنجاق"} onClick={() => moderate.mutate({ id: t.id, patch: { pinned: !t.pinned } })}>
                  {t.pinned ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />}
                </IconButton>
                <IconButton label={t.locked ? "باز کردن" : "بستن"} onClick={() => moderate.mutate({ id: t.id, patch: { locked: !t.locked } })}>
                  {t.locked ? <LockOpen className="size-4" aria-hidden /> : <Lock className="size-4" aria-hidden />}
                </IconButton>
                <IconButton label={t.hidden ? "نمایش دوباره" : "پنهان‌کردن"} onClick={() => moderate.mutate({ id: t.id, patch: { hidden: !t.hidden } })}>
                  <Flag className="size-4" aria-hidden />
                </IconButton>
                <IconButton
                  label="حذف"
                  danger
                  onClick={() => {
                    if (window.confirm("این موضوع و همه‌ی پاسخ‌هایش حذف شود؟")) remove.mutate(t.id);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                </IconButton>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-10 text-center text-sm text-muted-foreground">هنوز موضوعی مطرح نشده است.</p>
      )}
    </Card>
  );
}

function IconButton({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={`cursor-pointer rounded-lg p-2 text-muted-foreground hover:bg-muted ${danger ? "hover:text-danger" : "hover:text-foreground"}`}>
      {children}
    </button>
  );
}
