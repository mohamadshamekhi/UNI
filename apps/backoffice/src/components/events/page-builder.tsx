"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ExternalLink, Eye, EyeOff, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { useId, useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { Button } from "@uni/shared/ui/button";
import { Field, Input, Select } from "@uni/shared/ui/field";
import { useToast } from "@uni/shared/ui/toast";
import type { BannerPageSection, EventPage, EventPageSection, PageArea } from "@uni/shared/types";
import { uploadFile } from "@/components/news/upload";

/**
 * Conference page builder: the organiser places sections in three areas of the event page and
 * orders them. The map below mirrors the site — full-width top, then the main column (right) and
 * the side column (left) — so where a card sits here is where it shows there.
 */

const AREAS: { key: PageArea; label: string; hint: string }[] = [
  { key: "top", label: "بالای صفحه (تمام‌عرض)", hint: "پیش از ستون‌ها، در تمام عرض صفحه" },
  { key: "main", label: "ستون اصلی", hint: "ستون پهن سمت راست" },
  { key: "side", label: "ستون کناری", hint: "ستون باریک سمت چپ" },
];

const LABEL: Record<EventPageSection["type"], string> = {
  header: "عنوان و برگزارکننده",
  cover: "تصویر رویداد",
  details: "اطلاعات رویداد (زمان، مکان، ظرفیت، هزینه)",
  description: "توضیحات",
  registration: "ثبت‌نام و فراخوان مقاله",
  banner: "بنر",
};

/** Sections organisers can add; the event's own blocks are always there already. */
const ADDABLE: { type: "banner"; label: string }[] = [{ type: "banner", label: "بنر (تصویر عریض با زیرعنوان)" }];

const isBuiltin = (s: EventPageSection) => s.type !== "banner";
const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function PageBuilder({ slug, eventId, page, portalUrl, disabled }: { slug: string; eventId: string; page: EventPage; portalUrl: string; disabled?: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [sections, setSections] = useState<EventPageSection[]>(page.sections);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ type: "banner"; area: PageArea }>({ type: "banner", area: "top" });
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const addTypeId = useId();
  const addAreaId = useId();

  const change = (next: EventPageSection[]) => {
    setSections(next);
    setDirty(true);
  };
  const patch = (id: string, p: Partial<EventPageSection>) => change(sections.map((s) => (s.id === id ? ({ ...s, ...p } as EventPageSection) : s)));
  /** move within its area: swap with the neighbour of the same area */
  const move = (id: string, dir: -1 | 1) => {
    const i = sections.findIndex((s) => s.id === id);
    const area = sections[i]!.area;
    let j = i + dir;
    while (j >= 0 && j < sections.length && sections[j]!.area !== area) j += dir;
    if (j < 0 || j >= sections.length) return;
    const next = [...sections];
    [next[i], next[j]] = [next[j]!, next[i]!];
    change(next);
  };
  /** another area: it goes to the end of that area */
  const relocate = (id: string, area: PageArea) => {
    const s = sections.find((x) => x.id === id)!;
    change([...sections.filter((x) => x.id !== id), { ...s, area }]);
  };
  const add = () => {
    const s: BannerPageSection = { id: newId(), type: adding.type, area: adding.area, fileId: null, size: "tall" };
    change([...sections, s]);
    setOpen(s.id);
  };

  const save = async () => {
    setSaving(true);
    try {
      await api(`/v1/admin/events/${eventId}`, { method: "PATCH", tenant: slug, body: { page: { sections } } });
      await qc.invalidateQueries({ queryKey: ["event-admin", slug, eventId] });
      setDirty(false);
      toast("صفحه همایش ذخیره شد.");
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    if (!window.confirm("چیدمان به حالت پیش‌فرض برگردد؟ بخش‌های افزوده (مثل بنر) حذف می‌شوند.")) return;
    const order = ["cover", "header", "details", "description", "registration"];
    change(
      sections
        .filter(isBuiltin)
        .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type))
        .map((s) => ({ ...s, area: s.type === "registration" ? "side" : "main", hidden: false })),
    );
  };

  return (
    <div className="flex flex-col gap-5" data-guide="event-page-builder">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm leading-7 text-muted-foreground">
          جای هر بخش را در صفحه‌ی همایش تعیین کنید. نقشه‌ی زیر همان چیدمان سایت است: بالای صفحه در تمام عرض، و زیر آن ستون اصلی (راست) و ستون کناری (چپ). بخش‌های خود رویداد حذف نمی‌شوند ولی جابه‌جا و پنهان می‌شوند.
        </p>
        <a href={`${portalUrl}/${slug}/events/${eventId}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-sm hover:bg-muted/60">
          <ExternalLink aria-hidden className="size-4" />
          مشاهده در سایت
        </a>
      </div>

      <fieldset disabled={disabled} className="flex flex-col gap-4">
        <Zone area={AREAS[0]!} sections={sections} {...{ open, setOpen, move, relocate, patch, slug, eventId }} onRemove={(id) => change(sections.filter((s) => s.id !== id))} />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.55fr)]">
          <Zone area={AREAS[1]!} sections={sections} {...{ open, setOpen, move, relocate, patch, slug, eventId }} onRemove={(id) => change(sections.filter((s) => s.id !== id))} />
          <Zone area={AREAS[2]!} sections={sections} {...{ open, setOpen, move, relocate, patch, slug, eventId }} onRemove={(id) => change(sections.filter((s) => s.id !== id))} />
        </div>

        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-dashed border-border p-4" data-guide="event-page-add">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={addTypeId} className="text-sm font-medium">
              بخش تازه
            </label>
            <Select id={addTypeId} value={adding.type} onChange={(e) => setAdding({ ...adding, type: e.target.value as "banner" })}>
              {ADDABLE.map((a) => (
                <option key={a.type} value={a.type}>
                  {a.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={addAreaId} className="text-sm font-medium">
              کجای صفحه
            </label>
            <Select id={addAreaId} value={adding.area} onChange={(e) => setAdding({ ...adding, area: e.target.value as PageArea })}>
              {AREAS.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.label}
                </option>
              ))}
            </Select>
          </div>
          <Button variant="secondary" onClick={add}>
            <Plus aria-hidden className="size-4" />
            افزودن
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button loading={saving} onClick={() => void save()} disabled={!dirty} data-guide="event-page-save">
            ذخیره صفحه
          </Button>
          <Button variant="ghost" onClick={reset}>
            بازگشت به چیدمان پیش‌فرض
          </Button>
          {dirty && <span className="text-sm text-warning">تغییرات ذخیره نشده‌اند.</span>}
        </div>
      </fieldset>
    </div>
  );
}

interface ZoneProps {
  area: (typeof AREAS)[number];
  sections: EventPageSection[];
  open: string | null;
  setOpen: (id: string | null) => void;
  move: (id: string, dir: -1 | 1) => void;
  relocate: (id: string, area: PageArea) => void;
  patch: (id: string, p: Partial<EventPageSection>) => void;
  onRemove: (id: string) => void;
  slug: string;
  eventId: string;
}

function Zone({ area, sections, open, setOpen, move, relocate, patch, onRemove, slug, eventId }: ZoneProps) {
  const here = sections.filter((s) => s.area === area.key);
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-border bg-muted/30 p-3" data-guide={`event-page-zone-${area.key}`}>
      <h3 id={headingId} className="px-1 text-sm font-bold">
        {area.label}
        <span className="ms-2 text-xs font-normal text-muted-foreground">{area.hint}</span>
      </h3>
      {here.length === 0 ? (
        <p className="mt-2 rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">این بخش از صفحه خالی است.</p>
      ) : (
        <ol className="mt-2 flex flex-col gap-2">
          {here.map((s, i) => (
            <li key={s.id} className={`rounded-xl border border-border bg-card ${s.hidden ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 text-sm font-semibold">
                  {LABEL[s.type]}
                  {s.hidden && <span className="ms-2 text-xs font-normal text-muted-foreground">(پنهان)</span>}
                  {s.type === "banner" && !s.fileId && <span className="ms-2 text-xs font-normal text-warning">تصویر ندارد</span>}
                </span>
                <Select aria-label={`جای «${LABEL[s.type]}»`} className="h-8 w-auto text-xs" value={s.area} onChange={(e) => relocate(s.id, e.target.value as PageArea)}>
                  {AREAS.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </Select>
                <IconButton label={`بالاتر بردن «${LABEL[s.type]}»`} disabled={i === 0} onClick={() => move(s.id, -1)}>
                  <ArrowUp aria-hidden className="size-4" />
                </IconButton>
                <IconButton label={`پایین‌تر بردن «${LABEL[s.type]}»`} disabled={i === here.length - 1} onClick={() => move(s.id, 1)}>
                  <ArrowDown aria-hidden className="size-4" />
                </IconButton>
                <IconButton label={s.hidden ? `نمایش «${LABEL[s.type]}»` : `پنهان کردن «${LABEL[s.type]}»`} pressed={!!s.hidden} onClick={() => patch(s.id, { hidden: !s.hidden })}>
                  {s.hidden ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
                </IconButton>
                {s.type === "banner" && (
                  <>
                    <Button size="sm" variant="secondary" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
                      {open === s.id ? "بستن" : "ویرایش"}
                    </Button>
                    <IconButton label={`حذف «${LABEL[s.type]}»`} onClick={() => onRemove(s.id)}>
                      <Trash2 aria-hidden className="size-4 text-danger" />
                    </IconButton>
                  </>
                )}
              </div>
              {s.type === "banner" && open === s.id && <BannerEditor s={s} slug={slug} eventId={eventId} onChange={(p) => patch(s.id, p)} />}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function IconButton({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick} className="grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40">
      {children}
    </button>
  );
}

function BannerEditor({ s, slug, eventId, onChange }: { s: BannerPageSection; slug: string; eventId: string; onChange: (p: Partial<BannerPageSection>) => void }) {
  const toast = useToast();
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const saved = s.fileId ? `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${s.fileId}` : null;
  return (
    <div className="grid gap-4 border-t border-border px-3 py-3 sm:grid-cols-2">
      <div className="flex flex-col gap-2 sm:col-span-2">
        <span className="text-sm font-medium">تصویر بنر</span>
        {(preview || saved) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview ?? saved!} alt="پیش‌نمایش بنر" className="max-h-40 w-full rounded-xl object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border px-4 text-sm hover:border-primary/50">
            <ImagePlus aria-hidden className="size-4" />
            {uploading ? "در حال بارگذاری…" : s.fileId ? "تعویض تصویر" : "انتخاب تصویر"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setUploading(true);
                setPreview(URL.createObjectURL(f));
                void uploadFile(slug, f, "news_image")
                  .then((m) => onChange({ fileId: m.id }), (err) => toast(errorMessage(err)))
                  .finally(() => setUploading(false));
              }}
            />
          </label>
          {s.fileId && (
            <button type="button" onClick={() => { setPreview(null); onChange({ fileId: null }); }} className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-xl px-3 text-sm text-danger hover:bg-danger-bg">
              <X aria-hidden className="size-4" />
              حذف تصویر
            </button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">پیشنهاد: تصویر افقی، دست‌کم ۱۶۰۰ پیکسل عرض (PNG، JPG یا WebP، حداکثر ۵ مگابایت).</p>
      </div>
      <Field label="زیرعنوان" hint="روی بنر نوشته می‌شود؛ خالی یعنی بدون متن.">
        {(p) => <Input {...p} value={s.subtitle ?? ""} maxLength={300} onChange={(e) => onChange({ subtitle: e.target.value })} />}
      </Field>
      <Field label="ارتفاع بنر">
        {(p) => (
          <Select {...p} value={s.size ?? "tall"} onChange={(e) => onChange({ size: e.target.value as "short" | "tall" })}>
            <option value="tall">بلند</option>
            <option value="short">کوتاه</option>
          </Select>
        )}
      </Field>
    </div>
  );
}
