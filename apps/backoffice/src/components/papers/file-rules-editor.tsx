"use client";

import { Plus, Trash2 } from "lucide-react";
import { PAPER_FILE_FORMAT } from "@uni/shared/labels";
import { Checkbox, Field, Input } from "@uni/shared/ui/field";
import type { PaperFileFormat, PaperFileRules } from "@uni/shared/types";

export const DEFAULT_FILE_RULES: PaperFileRules = { formats: ["pdf", "docx"], maxMb: null, extras: [] };

const toggle = <T,>(list: T[], v: T, on: boolean) => (on ? [...new Set([...list, v])] : list.filter((x) => x !== v));
const newKey = () => `f${Math.random().toString(36).slice(2, 8)}`;

/** Phase 6 — the manuscript formats and size of a track, and the further files its papers come with. */
export function FileRulesEditor({ value, onChange }: { value: PaperFileRules; onChange: (v: PaperFileRules) => void }) {
  const setExtra = (i: number, patch: Partial<PaperFileRules["extras"][number]>) => onChange({ ...value, extras: value.extras.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <fieldset className="flex flex-col gap-4 rounded-2xl border border-border p-4">
      <legend className="px-1 text-sm font-bold">فایل‌های مقاله</legend>
      <div className="flex flex-wrap items-end gap-6">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">قالب فایل اصلی مقاله</span>
          <div className="flex gap-4">
            {(["pdf", "docx"] as const).map((f) => (
              <Checkbox
                key={f}
                label={PAPER_FILE_FORMAT[f].label}
                checked={value.formats.includes(f)}
                // at least one format stays on
                disabled={value.formats.length === 1 && value.formats.includes(f)}
                onChange={(e) => onChange({ ...value, formats: toggle(value.formats, f, e.target.checked) })}
              />
            ))}
          </div>
        </div>
        <Field label="حداکثر حجم (مگابایت)" hint="خالی یعنی ۳۰ مگابایت" className="w-44">
          {(p) => (
            <Input
              {...p}
              type="number"
              dir="ltr"
              min={1}
              max={30}
              value={value.maxMb ?? ""}
              onChange={(e) => onChange({ ...value, maxMb: e.target.value ? Math.min(30, Math.max(1, Number(e.target.value) || 1)) : null })}
            />
          )}
        </Field>
      </div>

      <div className="flex flex-col gap-3">
        <span className="text-sm font-medium">فایل‌های همراه</span>
        {value.extras.length === 0 && <p className="text-xs text-muted-foreground">فایل دیگری لازم نیست. مثلاً فرم واگذاری حق نشر یا نامه همراه را اینجا اضافه کنید.</p>}
        {value.extras.map((x, i) => (
          <div key={x.key} className="flex flex-col gap-3 rounded-xl bg-muted/40 p-3">
            <div className="flex items-end gap-2">
              <Field label="عنوان فایل" required className="flex-1">
                {(p) => <Input {...p} value={x.label} maxLength={120} onChange={(e) => setExtra(i, { label: e.target.value })} />}
              </Field>
              <button
                type="button"
                aria-label={`حذف ${x.label || "فایل"}`}
                onClick={() => onChange({ ...value, extras: value.extras.filter((_, j) => j !== i) })}
                className="grid size-10 cursor-pointer place-items-center rounded-lg text-danger hover:bg-danger/10"
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            </div>
            <Field label="راهنما برای نویسنده">
              {(p) => <Input {...p} value={x.hint ?? ""} maxLength={300} onChange={(e) => setExtra(i, { hint: e.target.value || null })} />}
            </Field>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-xs text-muted-foreground">قالب‌های مجاز:</span>
              {(Object.keys(PAPER_FILE_FORMAT) as PaperFileFormat[]).map((f) => (
                <Checkbox
                  key={f}
                  label={PAPER_FILE_FORMAT[f].label}
                  checked={x.formats.includes(f)}
                  disabled={x.formats.length === 1 && x.formats.includes(f)}
                  onChange={(e) => setExtra(i, { formats: toggle(x.formats, f, e.target.checked) })}
                />
              ))}
              <span className="ms-auto">
                <Checkbox label="الزامی" checked={x.required} onChange={(e) => setExtra(i, { required: e.target.checked })} />
              </span>
            </div>
          </div>
        ))}
        {value.extras.length < 10 && (
          <button
            type="button"
            onClick={() => onChange({ ...value, extras: [...value.extras, { key: newKey(), label: "", hint: null, formats: ["pdf"], required: true }] })}
            className="inline-flex h-10 w-fit cursor-pointer items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted"
          >
            <Plus aria-hidden className="size-4" />
            افزودن فایل همراه
          </button>
        )}
      </div>
    </fieldset>
  );
}
