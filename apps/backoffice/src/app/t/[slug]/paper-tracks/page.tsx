"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Route, UserCog } from "lucide-react";
import { useState } from "react";
import { api } from "@uni/shared/api";
import { toFaDigits } from "@uni/shared/format";
import { formatsLabel, REVIEW_MODE } from "@uni/shared/labels";
import { Badge } from "@uni/shared/ui/badge";
import { Button } from "@uni/shared/ui/button";
import { FormDialog } from "@uni/shared/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@uni/shared/ui/field";
import { PageHeader } from "@uni/shared/ui/layout";
import { EmptyState, QueryView } from "@uni/shared/ui/states";
import { useToast } from "@uni/shared/ui/toast";
import type { PaperTrack, ReviewMode, TrackManager } from "@uni/shared/types";
import { DEFAULT_FILE_RULES, FileRulesEditor } from "@/components/papers/file-rules-editor";
import { useSlug } from "@/lib/hooks";

const EMPTY = { nameFa: "", description: "", reviewMode: "double_blind" as ReviewMode, maxRounds: 3, reviewerDays: 14, minReviewers: 2, reviewerDownload: true, active: true, fileRules: DEFAULT_FILE_RULES };

/** Submission tracks (PAP-09): the review mode is copied into each paper and locked at submission. */
export default function PaperTracksPage() {
  const slug = useSlug();
  const q = useQuery({ queryKey: ["paper-tracks-admin", slug], queryFn: () => api<PaperTrack[]>("/v1/admin/paper-tracks", { tenant: slug }) });
  const managers = useQuery({ queryKey: ["paper-track-managers", slug], queryFn: () => api<TrackManager[]>("/v1/admin/paper-tracks/managers", { tenant: slug }) });
  const [editing, setEditing] = useState<PaperTrack | "new" | null>(null);
  return (
    <>
      <PageHeader
        eyebrow="پژوهش"
        title="روندهای ارسال مقاله"
        description="حالت داوری هر روند هنگام ارسال روی مقاله قفل می‌شود؛ تغییر آن فقط بر مقاله‌های بعدی اثر دارد. مدیر محور را از صفحه‌ی عضو، با افزودن نقش در دامنه‌ی «یک محور مقاله» تعیین کنید."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden className="size-4" />
            روند جدید
          </Button>
        }
      />
      <QueryView query={q} isEmpty={(d) => d.length === 0} empty={<EmptyState icon={Route} title="هنوز روندی تعریف نشده" description="بدون روند فعال، نویسندگان نمی‌توانند مقاله ارسال کنند." />}>
        {(list) => (
          <ul className="grid gap-3 md:grid-cols-2">
            {list.map((t) => (
              <li key={t.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{t.nameFa}</p>
                    {t.description && <p className="mt-1 text-sm text-muted-foreground">{t.description}</p>}
                  </div>
                  <Badge tone={t.active ? "success" : "neutral"}>{t.active ? "فعال" : "غیرفعال"}</Badge>
                </div>
                <p className="text-sm">
                  داوری <span className="font-semibold">{REVIEW_MODE[t.reviewMode].label}</span> · حداکثر {toFaDigits(String(t.maxRounds))} دور · مهلت داور {toFaDigits(String(t.reviewerDays))} روز
                </p>
                <p className="text-sm text-muted-foreground">
                  فایل مقاله: {formatsLabel(t.fileRules.formats)}
                  {t.fileRules.maxMb ? ` تا ${toFaDigits(String(t.fileRules.maxMb))} مگابایت` : ""}
                  {t.fileRules.extras.length > 0 && ` · فایل‌های همراه: ${t.fileRules.extras.map((x) => x.label + (x.required ? "" : " (اختیاری)")).join("، ")}`}
                </p>
                <div className="flex items-start gap-2 text-sm">
                  <UserCog aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span>
                    مدیر محور:{" "}
                    {managers.data?.filter((m) => m.trackId === t.id).map((m) => m.fullName).join("، ") || <span className="text-muted-foreground">ندارد (مدیران کل همه محورها را می‌بینند)</span>}
                  </span>
                </div>
                <Button size="sm" variant="secondary" className="self-start" onClick={() => setEditing(t)}>
                  <Pencil aria-hidden className="size-4" />
                  ویرایش
                </Button>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
      <TrackDialog target={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function TrackDialog({ target, onClose }: { target: PaperTrack | "new" | null; onClose: () => void }) {
  const slug = useSlug();
  const qc = useQueryClient();
  const toast = useToast();
  const [v, setV] = useState(EMPTY);
  const [last, setLast] = useState(target);
  if (target !== last) {
    setLast(target);
    if (target) setV(target === "new" ? EMPTY : { ...EMPTY, ...target, description: target.description ?? "" });
  }
  const num = (k: "maxRounds" | "reviewerDays" | "minReviewers", value: string) => setV({ ...v, [k]: Math.max(1, Number(value) || 1) });
  return (
    <FormDialog
      open={!!target}
      onClose={onClose}
      title={target === "new" ? "روند جدید" : "ویرایش روند"}
      submitLabel="ذخیره"
      onSubmit={async () => {
        if (v.fileRules.extras.some((x) => !x.label.trim())) throw new Error("عنوان همه فایل‌های همراه را بنویسید.");
        // only the editable fields: the API refuses unknown ones (id, tenantId, createdAt)
        const { nameFa, reviewMode, maxRounds, reviewerDays, minReviewers, reviewerDownload, active, fileRules } = v;
        const body = { nameFa, reviewMode, maxRounds, reviewerDays, minReviewers, reviewerDownload, active, fileRules, description: v.description.trim() || undefined };
        // a new track starts active; the flag is only sent when editing
        if (target === "new") await api("/v1/admin/paper-tracks", { method: "POST", tenant: slug, body: { ...body, active: undefined } });
        else await api(`/v1/admin/paper-tracks/${(target as PaperTrack).id}`, { method: "PATCH", tenant: slug, body });
        qc.invalidateQueries({ queryKey: ["paper-tracks-admin", slug] });
        toast("روند ذخیره شد.");
      }}
    >
      <Field label="نام" required>
        {(p) => <Input {...p} value={v.nameFa} maxLength={120} onChange={(e) => setV({ ...v, nameFa: e.target.value })} />}
      </Field>
      <Field label="توضیح">
        {(p) => <Textarea {...p} value={v.description} maxLength={1000} onChange={(e) => setV({ ...v, description: e.target.value })} />}
      </Field>
      <Field label="حالت داوری" hint={REVIEW_MODE[v.reviewMode].hint}>
        {(p) => (
          <Select {...p} value={v.reviewMode} onChange={(e) => setV({ ...v, reviewMode: e.target.value as ReviewMode })}>
            {Object.entries(REVIEW_MODE).map(([k, m]) => (
              <option key={k} value={k}>{m.label}</option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="حداکثر دور">{(p) => <Input {...p} type="number" dir="ltr" min={1} max={10} value={v.maxRounds} onChange={(e) => num("maxRounds", e.target.value)} />}</Field>
        <Field label="مهلت داور (روز)">{(p) => <Input {...p} type="number" dir="ltr" min={1} max={120} value={v.reviewerDays} onChange={(e) => num("reviewerDays", e.target.value)} />}</Field>
        <Field label="حداقل داور">{(p) => <Input {...p} type="number" dir="ltr" min={1} max={10} value={v.minReviewers} onChange={(e) => num("minReviewers", e.target.value)} />}</Field>
      </div>
      <Checkbox label="داوران بتوانند فایل مقاله را دریافت کنند" checked={v.reviewerDownload} onChange={(e) => setV({ ...v, reviewerDownload: e.target.checked })} />
      <FileRulesEditor value={v.fileRules} onChange={(fileRules) => setV({ ...v, fileRules })} />
      {target !== "new" && <Checkbox label="فعال (پذیرش مقاله جدید)" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />}
    </FormDialog>
  );
}
