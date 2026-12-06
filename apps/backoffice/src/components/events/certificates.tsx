"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, BadgeCheck, Ban, FileText, GraduationCap, ImageUp, Plus, Trash2, Users } from "lucide-react";
import { useRef, useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtDateTime, fmtNum } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { Checkbox, Field, Input, Select } from "@uni/shared/ui/field";
import { Card } from "@uni/shared/ui/layout";
import { useToast } from "@uni/shared/ui/toast";
import { CertificateSheet, FIELD_LABEL, backgroundUrl } from "@uni/shared/ui/certificate-sheet";
import type { CertificateField, CertificateKind, CertificateRow, CertificateTemplate, EventWorkshopAdmin } from "@uni/shared/types";
import { uploadFile } from "@/components/news/upload";

/**
 * EVT-13 — certificates in the panel: design one per kind by dragging the name, the title and
 * the code onto the artwork, then hand them out to the people who qualify.
 */

const KINDS: { key: CertificateKind; label: string; icon: typeof Award; hint: string }[] = [
  { key: "participation", label: "شرکت در همایش", icon: Users, hint: "برای ثبت‌نام‌شدگان (و همراهان، اگر بخواهید)." },
  { key: "workshop", label: "کارگاه آموزشی", icon: GraduationCap, hint: "برای هر کارگاه جداگانه صادر می‌شود." },
  { key: "paper", label: "ارائه مقاله", icon: FileText, hint: "برای نویسنده‌ی مقالات پذیرفته‌شده." },
  { key: "review", label: "داوری", icon: BadgeCheck, hint: "برای داورانی که داوری خود را ثبت کرده‌اند." },
];

const SAMPLE: Record<CertificateField["key"], string> = {
  fullName: "نام شرکت‌کننده",
  title: "عنوان همایش یا کارگاه",
  code: "ABC-DEF-123",
  eventTitle: "عنوان همایش",
  date: "۱۵ آذر ۱۴۰۴",
  organizer: "برگزارکننده",
  note: "توضیح",
  role: "نقش",
};

export function Certificates({ slug, eventId, disabled }: { slug: string; eventId: string; disabled?: boolean }) {
  const [kind, setKind] = useState<CertificateKind>("participation");
  const templates = useQuery({ queryKey: ["certificate-templates", slug, eventId], queryFn: () => api<CertificateTemplate[]>(`/v1/admin/events/${eventId}/certificate-templates`, { tenant: slug }) });
  const template = (templates.data ?? []).find((t) => t.kind === kind) ?? null;

  return (
    <fieldset disabled={disabled} className="grid gap-5">
      <Card title="نوع گواهی">
        <div className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-4">
          {KINDS.map((k) => {
            const has = (templates.data ?? []).some((t) => t.kind === k.key);
            const on = kind === k.key;
            return (
              <button
                key={k.key}
                type="button"
                onClick={() => setKind(k.key)}
                aria-pressed={on}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-start transition ${on ? "border-primary bg-primary/5" : "border-border hover:bg-muted/60"}`}
              >
                <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${on ? "bg-primary text-on-primary" : "bg-muted text-muted-foreground"}`}>
                  <k.icon className="size-4.5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold">{k.label}</span>
                  <span className="block text-xs text-muted-foreground">{has ? "قالب تعریف شده" : "بدون قالب"}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <Designer slug={slug} eventId={eventId} kind={kind} template={template} />
      <Issue slug={slug} eventId={eventId} kind={kind} hasTemplate={!!template} />
      <Issued slug={slug} eventId={eventId} />
    </fieldset>
  );
}

// ── the designer ───────────────────────────────────────────────────────────

function Designer({ slug, eventId, kind, template }: { slug: string; eventId: string; kind: CertificateKind; template: CertificateTemplate | null }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<CertificateTemplate | null>(null);
  const [active, setActive] = useState<CertificateField["key"] | null>(null);
  const [uploading, setUploading] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const key = `${template?.id ?? "new"}-${kind}`;
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setDraft(null);
    setActive(null);
  }

  const v: CertificateTemplate =
    draft ??
    template ?? {
      id: "",
      eventId,
      kind,
      title: KINDS.find((k) => k.key === kind)!.label,
      backgroundFileId: null,
      orientation: "landscape",
      fields: [{ key: "fullName", x: 50, y: 45, size: 30, weight: "bold", align: "center", color: "#111827" }],
      body: null,
      active: true,
    };
  const set = (patch: Partial<CertificateTemplate>) => setDraft({ ...v, ...patch });
  const setField = (i: number, patch: Partial<CertificateField>) => set({ fields: v.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });

  const save = useMutation({
    mutationFn: () =>
      api<CertificateTemplate>(template ? `/v1/admin/events/${eventId}/certificate-templates/${template.id}` : `/v1/admin/events/${eventId}/certificate-templates`, {
        method: template ? "PATCH" : "POST",
        tenant: slug,
        body: { kind: v.kind, title: v.title.trim(), backgroundFileId: v.backgroundFileId, orientation: v.orientation, fields: v.fields, body: v.body || undefined, active: v.active },
      }),
    onSuccess: async () => {
      toast("قالب گواهی ذخیره شد.");
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ["certificate-templates", slug, eventId] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => api(`/v1/admin/events/${eventId}/certificate-templates/${template!.id}`, { method: "DELETE", tenant: slug }),
    onSuccess: async () => {
      toast("قالب حذف شد.");
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ["certificate-templates", slug, eventId] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  /** drag a value to its place on the artwork */
  const drag = (fieldKey: CertificateField["key"], e: React.PointerEvent<HTMLDivElement>) => {
    const box = sheet.current?.getBoundingClientRect();
    if (!box) return;
    setActive(fieldKey);
    const move = (ev: PointerEvent) => {
      const x = Math.min(100, Math.max(0, ((box.right - ev.clientX) / box.width) * 100));
      const y = Math.min(100, Math.max(0, ((ev.clientY - box.top) / box.height) * 100));
      setDraft((d) => {
        const base = d ?? v;
        return { ...base, fields: base.fields.map((f) => (f.key === fieldKey ? { ...f, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 } : f)) };
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };

  const free = (Object.keys(FIELD_LABEL) as CertificateField["key"][]).filter((k) => !v.fields.some((f) => f.key === k));

  return (
    <Card
      title="طراحی قالب"
      actions={
        <div className="flex items-center gap-2">
          {template && (
            <Button variant="ghost" className="text-danger" onClick={() => remove.mutate()} loading={remove.isPending}>
              حذف قالب
            </Button>
          )}
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!v.title.trim() || !v.fields.length}>
            ذخیره قالب
          </Button>
        </div>
      }
    >
      <div className="grid gap-5 p-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid gap-3">
          <div ref={sheet} className="overflow-hidden rounded-xl border border-border shadow-sm">
            <CertificateSheet
              orientation={v.orientation}
              background={v.backgroundFileId && template?.id ? backgroundUrl(slug, template.id) : null}
              fields={v.fields}
              values={SAMPLE}
              onFieldPointerDown={drag}
              activeKey={active}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            هر مقدار را روی تصویر بکشید تا جای آن مشخص شود. اندازه و رنگ را از فهرست کنار صفحه تنظیم کنید. خروجی چاپ دقیقاً همین است (A4).
          </p>
        </div>

        <div className="grid content-start gap-4">
          <Field label="عنوان قالب" required>
            {(p) => <Input {...p} value={v.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} />}
          </Field>
          <Field label="جهت صفحه">
            {(p) => (
              <Select {...p} value={v.orientation} onChange={(e) => set({ orientation: e.target.value as "landscape" | "portrait" })}>
                <option value="landscape">افقی</option>
                <option value="portrait">عمودی</option>
              </Select>
            )}
          </Field>

          <div className="grid gap-2">
            <span className="text-sm font-medium">تصویر پس‌زمینه</span>
            <label className="inline-flex h-10 w-fit cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-muted">
              <ImageUp className="size-4" aria-hidden />
              {uploading ? "در حال بارگذاری…" : v.backgroundFileId ? "تعویض تصویر" : "انتخاب تصویر"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setUploading(true);
                  void uploadFile(slug, f, "news_image")
                    .then((up) => set({ backgroundFileId: up.id }))
                    .catch((err) => toast(errorMessage(err)))
                    .finally(() => setUploading(false));
                }}
              />
            </label>
            {v.backgroundFileId && !template?.backgroundFileId ? <p className="text-xs text-muted-foreground">برای دیدن تصویر، ابتدا قالب را ذخیره کنید.</p> : null}
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-medium">مقادیر روی گواهی</span>
            {v.fields.map((f, i) => (
              <div key={f.key} className={`grid gap-2 rounded-xl border p-3 ${active === f.key ? "border-primary" : "border-border"}`}>
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setActive(f.key)} className="cursor-pointer text-sm font-semibold">
                    {FIELD_LABEL[f.key]}
                  </button>
                  <button type="button" aria-label={`حذف ${FIELD_LABEL[f.key]}`} onClick={() => set({ fields: v.fields.filter((_, j) => j !== i) })} className="cursor-pointer rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-danger">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs text-muted-foreground">
                    اندازه
                    <Input type="number" min={6} max={120} value={f.size} onChange={(e) => setField(i, { size: Number(e.target.value) || 18 })} />
                  </label>
                  <label className="text-xs text-muted-foreground">
                    چینش
                    <Select value={f.align ?? "center"} onChange={(e) => setField(i, { align: e.target.value as CertificateField["align"] })}>
                      <option value="center">وسط</option>
                      <option value="start">راست</option>
                      <option value="end">چپ</option>
                    </Select>
                  </label>
                  <label className="text-xs text-muted-foreground">
                    رنگ
                    <Input type="color" value={f.color ?? "#111827"} onChange={(e) => setField(i, { color: e.target.value })} className="h-10 p-1" />
                  </label>
                </div>
                <Checkbox label="درشت (bold)" checked={f.weight === "bold"} onChange={(e) => setField(i, { weight: e.target.checked ? "bold" : "normal" })} />
              </div>
            ))}
            {free.length ? (
              <Select
                value=""
                aria-label="افزودن مقدار"
                onChange={(e) => {
                  const k = e.target.value as CertificateField["key"];
                  // a new value lands below the last one, so nothing is dropped on top of anything
                  const y = Math.min(92, Math.max(20, ...v.fields.map((f) => f.y)) + 12);
                  if (k) set({ fields: [...v.fields, { key: k, x: 50, y, size: 16, weight: "normal", align: "center", color: "#111827" }] });
                }}
              >
                <option value="">افزودن مقدار…</option>
                {free.map((k) => (
                  <option key={k} value={k}>
                    {FIELD_LABEL[k]}
                  </option>
                ))}
              </Select>
            ) : null}
          </div>
        </div>
      </div>
    </Card>
  );
}

// ── issuing ────────────────────────────────────────────────────────────────

function Issue({ slug, eventId, kind, hasTemplate }: { slug: string; eventId: string; kind: CertificateKind; hasTemplate: boolean }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [attendedOnly, setAttendedOnly] = useState(kind === "participation");
  const [companions, setCompanions] = useState(false);
  const [refId, setRefId] = useState("");
  const workshops = useQuery({
    queryKey: ["event-workshops", slug, eventId],
    queryFn: () => api<EventWorkshopAdmin[]>(`/v1/admin/events/${eventId}/workshops`, { tenant: slug }),
    enabled: kind === "workshop",
  });
  const body = { kind, attendedOnly, companions, ...(kind === "workshop" && refId ? { refId } : {}) };

  const preview = useQuery({
    queryKey: ["certificate-preview", slug, eventId, JSON.stringify(body)],
    queryFn: () => api<{ candidates: number; issued: number; names: string[] }>(`/v1/admin/events/${eventId}/certificates/preview`, { method: "POST", tenant: slug, body }),
    enabled: hasTemplate && (kind !== "workshop" || !!refId),
  });

  const issue = useMutation({
    mutationFn: () => api<{ issued: number; skipped: number }>(`/v1/admin/events/${eventId}/certificates/issue`, { method: "POST", tenant: slug, body }),
    onSuccess: async (r) => {
      toast(r.issued ? `${fmtNum(r.issued)} گواهی صادر شد.` : "گواهی تازه‌ای صادر نشد؛ همه قبلاً گواهی داشتند.");
      await qc.invalidateQueries({ queryKey: ["certificates", slug, eventId] });
      await qc.invalidateQueries({ queryKey: ["certificate-preview", slug, eventId] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  return (
    <Card title="صدور گواهی">
      <div className="grid gap-4 p-5">
        <p className="text-sm leading-7 text-muted-foreground">{KINDS.find((k) => k.key === kind)!.hint}</p>
        {kind === "workshop" ? (
          <Field label="کارگاه" required>
            {(p) => (
              <Select {...p} value={refId} onChange={(e) => setRefId(e.target.value)}>
                <option value="">انتخاب کنید…</option>
                {(workshops.data ?? []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
        {kind === "participation" || kind === "workshop" ? (
          <div className="grid gap-2">
            <Checkbox label="فقط کسانی که حضورشان ثبت شده است" checked={attendedOnly} onChange={(e) => setAttendedOnly(e.target.checked)} />
            {kind === "participation" ? <Checkbox label="برای همراهان هم صادر شود" checked={companions} onChange={(e) => setCompanions(e.target.checked)} /> : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted/60 p-3">
          <span className="text-sm">
            واجد شرایط: <strong>{preview.data ? fmtNum(preview.data.candidates) : "—"}</strong> نفر
            {preview.data?.issued ? <span className="text-muted-foreground"> · تاکنون {fmtNum(preview.data.issued)} گواهی صادر شده</span> : null}
          </span>
          <Button className="ms-auto" onClick={() => issue.mutate()} loading={issue.isPending} disabled={!hasTemplate || !preview.data?.candidates}>
            <Plus className="size-4" aria-hidden />
            صدور
          </Button>
        </div>
        {!hasTemplate ? <p className="text-sm text-danger">برای این نوع، اول قالب را تعریف و ذخیره کنید.</p> : null}
      </div>
    </Card>
  );
}

// ── what has been issued ───────────────────────────────────────────────────

function Issued({ slug, eventId }: { slug: string; eventId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["certificates", slug, eventId], queryFn: () => api<CertificateRow[]>(`/v1/admin/events/${eventId}/certificates`, { tenant: slug }) });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/v1/admin/certificates/${id}`, { method: "DELETE", tenant: slug }),
    onSuccess: async () => {
      toast("گواهی باطل شد.");
      await qc.invalidateQueries({ queryKey: ["certificates", slug, eventId] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const rows = q.data ?? [];
  return (
    <Card title={`گواهی‌های صادرشده${rows.length ? ` (${fmtNum(rows.length)})` : ""}`}>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-start text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-start font-medium">نام</th>
                <th className="px-4 py-2 text-start font-medium">نوع</th>
                <th className="px-4 py-2 text-start font-medium">عنوان</th>
                <th className="px-4 py-2 text-start font-medium">کد رهگیری</th>
                <th className="px-4 py-2 text-start font-medium">تاریخ صدور</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((c) => (
                <tr key={c.id} className={c.revokedAt ? "text-muted-foreground line-through" : ""}>
                  <td className="px-4 py-2 font-medium">{c.fullName}</td>
                  <td className="px-4 py-2">{KINDS.find((k) => k.key === c.kind)?.label ?? c.kind}</td>
                  <td className="max-w-[20rem] truncate px-4 py-2">{c.title}</td>
                  <td className="px-4 py-2 font-mono" dir="ltr">
                    {c.code}
                  </td>
                  <td className="px-4 py-2">{fmtDateTime(c.issuedAt)}</td>
                  <td className="px-4 py-2 text-end">
                    {!c.revokedAt && (
                      <button type="button" onClick={() => revoke.mutate(c.id)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-danger">
                        <Ban className="size-3.5" aria-hidden />
                        ابطال
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-5 py-10 text-center text-sm text-muted-foreground">هنوز گواهی‌ای صادر نشده است.</p>
      )}
    </Card>
  );
}
