"use client";

import { CheckCircle2, Paperclip } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtBytes } from "@uni/shared/format";
import { formatsLabel, PAPER_FILE_FORMAT } from "@uni/shared/labels";
import type { PaperExtraFile } from "@uni/shared/types";

export type Uploaded = { id: string; name: string; size: number };

/**
 * Phase 6 — the further files a track asks for (copyright form, cover letter…), one picker each.
 * On a revision `kept` names the files the last version already has: sending nothing keeps them.
 */
export function ExtraFiles({
  tenant,
  rules,
  value,
  onChange,
  errors = {},
  kept = {},
}: {
  tenant: string;
  rules: PaperExtraFile[];
  value: Record<string, Uploaded>;
  onChange: (v: Record<string, Uploaded>) => void;
  errors?: Record<string, string>;
  kept?: Record<string, string>;
}) {
  if (!rules.length) return null;
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-1 text-sm font-bold">فایل‌های همراه مقاله</legend>
      {rules.map((r) => (
        <ExtraFile key={r.key} tenant={tenant} rule={r} value={value[r.key] ?? null} kept={kept[r.key]} error={errors[r.key]} onChange={(f) => {
          const next = { ...value };
          if (f) next[r.key] = f;
          else delete next[r.key];
          onChange(next);
        }} />
      ))}
    </fieldset>
  );
}

function ExtraFile({ tenant, rule, value, kept, error, onChange }: { tenant: string; rule: PaperExtraFile; value: Uploaded | null; kept?: string; error?: string; onChange: (v: Uploaded | null) => void }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const id = `extra-${rule.key}`;
  const upload = async (f: File) => {
    setFailed(null);
    if (f.size > 20 * 1024 * 1024) return setFailed("حجم فایل باید کمتر از ۲۰ مگابایت باشد.");
    const fd = new FormData();
    fd.set("purpose", "paper_attachment");
    fd.set("file", f);
    setPending(true);
    try {
      const row = await api<{ id: string }>("/v1/files", { method: "POST", tenant, body: fd });
      onChange({ id: row.id, name: f.name, size: f.size });
    } catch (e) {
      setFailed(errorMessage(e));
    } finally {
      setPending(false);
    }
  };
  const msg = error ?? failed;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">
        {rule.label}
        {rule.required && !kept && <span className="text-danger" aria-hidden> *</span>}
        {!rule.required && <span className="text-xs font-normal text-muted-foreground"> (اختیاری)</span>}
      </span>
      {rule.hint && <p className="text-xs leading-6 text-muted-foreground">{rule.hint}</p>}
      <label
        htmlFor={id}
        className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-sm hover:border-primary ${msg ? "border-danger" : "border-border"} bg-muted/30`}
      >
        {value ? <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success" /> : <Paperclip aria-hidden className="size-5 shrink-0 text-primary" />}
        {pending ? (
          "در حال بارگذاری…"
        ) : value ? (
          <span dir="auto" className="font-medium">
            {value.name} · {fmtBytes(value.size)}
          </span>
        ) : kept ? (
          <span>
            فایل نسخه قبل (<span dir="auto">{kept}</span>) می‌ماند؛ برای جایگزینی فایل تازه انتخاب کنید.
          </span>
        ) : (
          <span className="text-muted-foreground">انتخاب فایل {formatsLabel(rule.formats)}</span>
        )}
      </label>
      <input
        id={id}
        type="file"
        className="sr-only"
        aria-invalid={msg ? true : undefined}
        accept={rule.formats.map((f) => PAPER_FILE_FORMAT[f].accept).join(",")}
        disabled={pending}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void upload(f);
        }}
      />
      {msg && (
        <p role="alert" className="text-xs text-danger">
          {msg}
        </p>
      )}
    </div>
  );
}
