"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CalendarPlus, ExternalLink, Eye, EyeOff, FileUp, ImagePlus, Plus, Trash2, UserRound, X } from "lucide-react";
import { useId, useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtBytes } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { Field, Input, Select, Textarea } from "@uni/shared/ui/field";
import { JalaliDateInput } from "@uni/shared/ui/jalali-date-input";
import { useToast } from "@uni/shared/ui/toast";
import type { TextPageSection, AnnouncementsPageSection, BannerPageSection, DatesPageSection, DownloadsPageSection, EventPage, EventPageSection, PageArea, PeoplePageSection, SponsorsPageSection } from "@uni/shared/types";
import { RichText } from "@/components/news/rich-text";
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
  header: "سربرگ (عنوان، دکمه‌ها، شمارش معکوس)",
  cover: "تصویر رویداد",
  details: "اطلاعات رویداد (زمان، مکان، ظرفیت، هزینه)",
  description: "توضیحات",
  registration: "ثبت‌نام و فراخوان مقاله",
  banner: "بنر",
  dates: "تاریخ‌های مهم",
  people: "سخنرانان / دبیران",
  sponsors: "حامیان و نمایه‌ها",
  downloads: "فایل‌ها برای دانلود",
  announcements: "اطلاعیه‌ها",
  text: "متن آزاد",
};

/** Sections organisers can add; the event's own blocks are always there already. */
type AddableType = "banner" | "dates" | "people" | "sponsors" | "downloads" | "announcements" | "text";
const ADDABLE: { type: AddableType; label: string; area: PageArea }[] = [
  { type: "banner", label: "بنر (تصویر عریض با زیرعنوان)", area: "top" },
  { type: "dates", label: "تاریخ‌های مهم (جدول تاریخ‌ها)", area: "side" },
  { type: "people", label: "سخنرانان / دبیران (عکس، نام، سمت)", area: "main" },
  { type: "sponsors", label: "حامیان و نمایه‌ها (ردیف لوگوها)", area: "main" },
  { type: "downloads", label: "فایل‌ها برای دانلود (قالب مقاله، پوستر…)", area: "side" },
  { type: "announcements", label: "اطلاعیه‌ها (خبر، تمدید مهلت، پوستر)", area: "main" },
  { type: "text", label: "متن آزاد (محورها، متن فراخوان…)", area: "main" },
];

const ADDED: EventPageSection["type"][] = ["banner", "dates", "people", "sponsors", "downloads", "announcements", "text"];
type FileMeta = Record<string, { mimeType: string; sizeBytes: number }>;
const isBuiltin = (s: EventPageSection) => !ADDED.includes(s.type);

/** Dates already set on the event, offered as key-date rows. */
export interface EventDates {
  startsAt?: string | null;
  paperDeadline?: string | null;
  registrationDeadline?: string | null;
}
/** calendar day of an instant in Tehran, as the date picker expects (YYYY-MM-DD) */
const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function PageBuilder({ slug, eventId, page, portalUrl, disabled, dates, files = {} }: { slug: string; eventId: string; page: EventPage; portalUrl: string; disabled?: boolean; dates: EventDates; files?: FileMeta }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [sections, setSections] = useState<EventPageSection[]>(page.sections);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ type: AddableType; area: PageArea }>({ type: "banner", area: "top" });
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
    const s: EventPageSection =
      adding.type === "dates"
        ? { id: newId(), type: "dates", area: adding.area, title: "تاریخ‌های مهم", rows: [] }
        : adding.type === "people"
          ? { id: newId(), type: "people", area: adding.area, title: "سخنرانان", items: [] }
          : adding.type === "sponsors"
            ? { id: newId(), type: "sponsors", area: adding.area, title: "حامیان و نمایه‌ها", items: [] }
            : adding.type === "downloads"
              ? { id: newId(), type: "downloads", area: adding.area, title: "فایل‌ها", items: [] }
              : adding.type === "announcements"
                ? { id: newId(), type: "announcements", area: adding.area, title: "اطلاعیه‌ها", items: [] }
                : adding.type === "text"
                  ? { id: newId(), type: "text", area: adding.area, title: "", html: "" }
                  : { id: newId(), type: "banner", area: adding.area, fileId: null, size: "tall" };
    change([...sections, s]);
    setOpen(s.id);
  };

  const save = async () => {
    const incomplete = sections.some((s) => s.type === "dates" && s.rows.some((r) => !r.label.trim() || !r.date));
    if (incomplete) return toast("هر ردیف «تاریخ‌های مهم» باید عنوان و تاریخ داشته باشد.");
    if (sections.some((s) => s.type === "people" && s.items.some((p) => !p.name.trim()))) return toast("نام هر سخنران یا دبیر را بنویسید.");
    if (sections.some((s) => s.type === "people" && s.items.some((p) => p.link && !/^https?:\/\/\S+$/.test(p.link)))) return toast("پیوند سخنران باید با http:// یا https:// شروع شود.");
    if (sections.some((s) => s.type === "downloads" && s.items.some((d) => !d.name.trim()))) return toast("برای هر فایل یک نام بنویسید.");
    if (sections.some((s) => s.type === "announcements" && s.items.some((a) => !a.title.trim() || !a.date))) return toast("هر اطلاعیه باید عنوان و تاریخ داشته باشد.");
    if (sections.some((s) => s.type === "sponsors" && s.items.some((p) => !p.name.trim()))) return toast("نام هر حامی را بنویسید؛ برای کسانی که تصویر را نمی‌بینند هم خوانده می‌شود.");
    if (sections.some((s) => s.type === "sponsors" && s.items.some((p) => p.link && !/^https?:\/\/\S+$/.test(p.link)))) return toast("پیوند حامی باید با http:// یا https:// شروع شود.");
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
          جای هر بخش را در صفحه‌ی همایش تعیین کنید. نقشه‌ی زیر همان چیدمان سایت است: بالای صفحه در تمام عرض، و زیر آن ستون اصلی (راست) و ستون کناری (چپ). بخش‌های خود رویداد حذف نمی‌شوند ولی جابه‌جا و پنهان می‌شوند. «سربرگ» همیشه بالای صفحه و در تمام عرض نمایش داده می‌شود و اولین بنرِ «بالای صفحه» (یا تصویر رویداد) تصویر آن می‌شود؛ اگر سربرگ را به ستون کناری ببرید، به‌صورت یک کارت ساده نمایش داده می‌شود.
        </p>
        <a href={`${portalUrl}/${slug}/events/${eventId}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-sm hover:bg-muted/60">
          <ExternalLink aria-hidden className="size-4" />
          مشاهده در سایت
        </a>
      </div>

      <fieldset disabled={disabled} className="flex flex-col gap-4">
        <Zone area={AREAS[0]!} sections={sections} {...{ open, setOpen, move, relocate, patch, slug, eventId, dates, files }} onRemove={(id) => change(sections.filter((s) => s.id !== id))} />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.55fr)]">
          <Zone area={AREAS[1]!} sections={sections} {...{ open, setOpen, move, relocate, patch, slug, eventId, dates, files }} onRemove={(id) => change(sections.filter((s) => s.id !== id))} />
          <Zone area={AREAS[2]!} sections={sections} {...{ open, setOpen, move, relocate, patch, slug, eventId, dates, files }} onRemove={(id) => change(sections.filter((s) => s.id !== id))} />
        </div>

        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-dashed border-border p-4" data-guide="event-page-add">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={addTypeId} className="text-sm font-medium">
              بخش تازه
            </label>
            <Select
              id={addTypeId}
              value={adding.type}
              onChange={(e) => {
                const a = ADDABLE.find((x) => x.type === e.target.value)!;
                setAdding({ type: a.type, area: a.area }); // each kind starts where it usually goes
              }}
            >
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
  dates: EventDates;
  files: FileMeta;
}

function Zone({ area, sections, open, setOpen, move, relocate, patch, onRemove, slug, eventId, dates, files }: ZoneProps) {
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
                  {s.type === "dates" && <span className="ms-2 text-xs font-normal text-muted-foreground">{s.rows.length ? `${s.rows.length.toLocaleString("fa-IR")} ردیف` : "بدون ردیف"}</span>}
                  {s.type === "people" && <span className="ms-2 text-xs font-normal text-muted-foreground">{s.items.length ? `${s.items.length.toLocaleString("fa-IR")} نفر` : "بدون نفر"}</span>}
                  {s.type === "text" && <span className="ms-2 text-xs font-normal text-muted-foreground">{s.title?.trim() || (s.html ? "بدون عنوان" : "خالی")}</span>}
                  {s.type === "announcements" && <span className="ms-2 text-xs font-normal text-muted-foreground">{s.items.length ? `${s.items.length.toLocaleString("fa-IR")} اطلاعیه` : "بدون اطلاعیه"}</span>}
                  {s.type === "downloads" && <span className="ms-2 text-xs font-normal text-muted-foreground">{s.items.length ? `${s.items.length.toLocaleString("fa-IR")} فایل` : "بدون فایل"}</span>}
                  {s.type === "sponsors" && <span className="ms-2 text-xs font-normal text-muted-foreground">{s.items.length ? `${s.items.length.toLocaleString("fa-IR")} حامی` : "بدون حامی"}</span>}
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
                {!isBuiltin(s) && (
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
              {s.type === "dates" && open === s.id && <DatesEditor s={s} dates={dates} onChange={(p) => patch(s.id, p)} />}
              {s.type === "people" && open === s.id && <PeopleEditor s={s} slug={slug} eventId={eventId} onChange={(p) => patch(s.id, p)} />}
              {s.type === "text" && open === s.id && <TextEditor s={s} onChange={(p) => patch(s.id, p)} />}
              {s.type === "announcements" && open === s.id && <AnnouncementsEditor s={s} slug={slug} eventId={eventId} onChange={(p) => patch(s.id, p)} />}
              {s.type === "downloads" && open === s.id && <DownloadsEditor s={s} slug={slug} files={files} onChange={(p) => patch(s.id, p)} />}
              {s.type === "sponsors" && open === s.id && <SponsorsEditor s={s} slug={slug} eventId={eventId} onChange={(p) => patch(s.id, p)} />}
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

function DatesEditor({ s, dates, onChange }: { s: DatesPageSection; dates: EventDates; onChange: (p: Partial<DatesPageSection>) => void }) {
  const rows = s.rows;
  const uid = useId();
  const setRows = (next: DatesPageSection["rows"]) => onChange({ rows: next });
  const setRow = (i: number, p: Partial<DatesPageSection["rows"][number]>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const swap = (i: number, j: number) => {
    const next = [...rows];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setRows(next);
  };
  // the dates the organiser already set on the event, skipping ones already in the table
  const known = [
    dates.paperDeadline && { label: "مهلت ارسال مقاله", date: day(dates.paperDeadline) },
    dates.registrationDeadline && { label: "مهلت ثبت‌نام", date: day(dates.registrationDeadline) },
    dates.startsAt && { label: "برگزاری همایش", date: day(dates.startsAt) },
  ].filter((r): r is { label: string; date: string } => !!r && !rows.some((x) => x.label === r.label && x.date === r.date));
  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 py-3">
      <Field label="عنوان بخش">{(p) => <Input {...p} value={s.title ?? ""} maxLength={120} placeholder="تاریخ‌های مهم" onChange={(e) => onChange({ title: e.target.value })} />}</Field>
      {rows.length === 0 ? (
        <p className="rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">هنوز ردیفی ندارد. ردیف اضافه کنید یا تاریخ‌های خود رویداد را بیاورید.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <li key={i} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
              <Input aria-label={`عنوان ردیف ${(i + 1).toLocaleString("fa-IR")}`} placeholder="مثلاً: مهلت ارسال مقاله" value={r.label} maxLength={120} aria-invalid={!r.label.trim() || undefined} onChange={(e) => setRow(i, { label: e.target.value })} />
              <div>
                <label htmlFor={`${uid}-d${i}`} className="sr-only">
                  تاریخ ردیف {(i + 1).toLocaleString("fa-IR")}
                </label>
                <JalaliDateInput id={`${uid}-d${i}`} aria-invalid={!r.date || undefined} value={r.date} onChange={(d) => setRow(i, { date: d })} />
              </div>
              <Input aria-label={`یادداشت ردیف ${(i + 1).toLocaleString("fa-IR")}`} placeholder="یادداشت (مثلاً: تمدید شد)" value={r.note ?? ""} maxLength={120} onChange={(e) => setRow(i, { note: e.target.value || undefined })} />
              <div className="flex items-center gap-1">
                <IconButton label="ردیف بالاتر" disabled={i === 0} onClick={() => swap(i, i - 1)}>
                  <ArrowUp aria-hidden className="size-4" />
                </IconButton>
                <IconButton label="ردیف پایین‌تر" disabled={i === rows.length - 1} onClick={() => swap(i, i + 1)}>
                  <ArrowDown aria-hidden className="size-4" />
                </IconButton>
                <IconButton label="حذف ردیف" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                  <Trash2 aria-hidden className="size-4 text-danger" />
                </IconButton>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={rows.length >= 20} onClick={() => setRows([...rows, { label: "", date: "" }])}>
          <Plus aria-hidden className="size-4" />
          افزودن ردیف
        </Button>
        {known.length > 0 && (
          <Button size="sm" variant="ghost" disabled={rows.length + known.length > 20} onClick={() => setRows([...rows, ...known].sort((a, b) => a.date.localeCompare(b.date)))}>
            <CalendarPlus aria-hidden className="size-4" />
            پر کردن از تاریخ‌های رویداد
          </Button>
        )}
      </div>
    </div>
  );
}

type Person = PeoplePageSection["items"][number];

function PeopleEditor({ s, slug, eventId, onChange }: { s: PeoplePageSection; slug: string; eventId: string; onChange: (p: Partial<PeoplePageSection>) => void }) {
  const toast = useToast();
  const uid = useId();
  // local previews of photos chosen in this visit (saved ones load from the page's public file route)
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState<number | null>(null);
  const items = s.items;
  const setItems = (next: Person[]) => onChange({ items: next });
  const setItem = (i: number, p: Partial<Person>) => setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const swap = (i: number, j: number) => {
    const next = [...items];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setItems(next);
  };
  const photo = (p: Person) => (p.fileId ? (previews[p.fileId] ?? `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${p.fileId}`) : null);
  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 py-3">
      <Field label="عنوان بخش">{(p) => <Input {...p} value={s.title ?? ""} maxLength={120} placeholder="سخنرانان" onChange={(e) => onChange({ title: e.target.value })} />}</Field>
      {items.length === 0 ? (
        <p className="rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">هنوز کسی اضافه نشده است.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map((p, i) => {
            const n = (i + 1).toLocaleString("fa-IR");
            const src = photo(p);
            return (
              <li key={i} className="flex flex-wrap items-start gap-3 rounded-xl border border-border p-3">
                <div className="flex flex-col items-center gap-1.5">
                  <span className="grid size-16 place-items-center overflow-hidden rounded-full bg-muted text-muted-foreground">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt="" className="size-full object-cover" />
                    ) : (
                      <UserRound aria-hidden className="size-7" />
                    )}
                  </span>
                  <label className="cursor-pointer text-xs text-primary underline">
                    {uploading === i ? "در حال بارگذاری…" : p.fileId ? "تعویض عکس" : "افزودن عکس"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      aria-label={`عکس نفر ${n}`}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setUploading(i);
                        void uploadFile(slug, f, "news_image")
                          .then(
                            (m) => {
                              setPreviews((x) => ({ ...x, [m.id]: URL.createObjectURL(f) }));
                              setItem(i, { fileId: m.id });
                            },
                            (err) => toast(errorMessage(err)),
                          )
                          .finally(() => setUploading(null));
                      }}
                    />
                  </label>
                  {p.fileId && (
                    <button type="button" className="cursor-pointer text-xs text-danger" onClick={() => setItem(i, { fileId: null })}>
                      حذف عکس
                    </button>
                  )}
                </div>
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                  <Input aria-label={`نام نفر ${n}`} placeholder="نام و نام خانوادگی (مثلاً: دکتر سارا رضایی)" value={p.name} maxLength={120} aria-invalid={!p.name.trim() || undefined} onChange={(e) => setItem(i, { name: e.target.value })} />
                  <Input aria-label={`سمت نفر ${n}`} placeholder="سمت (مثلاً: دبیر علمی همایش)" value={p.role ?? ""} maxLength={160} onChange={(e) => setItem(i, { role: e.target.value || undefined })} />
                  <Input aria-label={`پیوند نفر ${n}`} id={`${uid}-l${i}`} className="sm:col-span-2" dir="ltr" type="url" placeholder="https://… (اختیاری؛ صفحه‌ی شخصی یا رزومه)" value={p.link ?? ""} maxLength={500} onChange={(e) => setItem(i, { link: e.target.value || undefined })} />
                </div>
                <div className="flex items-center gap-1">
                  <IconButton label={`بالاتر بردن نفر ${n}`} disabled={i === 0} onClick={() => swap(i, i - 1)}>
                    <ArrowUp aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`پایین‌تر بردن نفر ${n}`} disabled={i === items.length - 1} onClick={() => swap(i, i + 1)}>
                    <ArrowDown aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`حذف نفر ${n}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden className="size-4 text-danger" />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <Button size="sm" variant="secondary" className="self-start" disabled={items.length >= 30} onClick={() => setItems([...items, { name: "", fileId: null }])}>
        <Plus aria-hidden className="size-4" />
        افزودن نفر
      </Button>
    </div>
  );
}

type Sponsor = SponsorsPageSection["items"][number];

function SponsorsEditor({ s, slug, eventId, onChange }: { s: SponsorsPageSection; slug: string; eventId: string; onChange: (p: Partial<SponsorsPageSection>) => void }) {
  const toast = useToast();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState<number | null>(null);
  const items = s.items;
  const setItems = (next: Sponsor[]) => onChange({ items: next });
  const setItem = (i: number, p: Partial<Sponsor>) => setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const swap = (i: number, j: number) => {
    const next = [...items];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setItems(next);
  };
  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 py-3">
      <Field label="عنوان بخش">{(p) => <Input {...p} value={s.title ?? ""} maxLength={120} placeholder="حامیان و نمایه‌ها" onChange={(e) => onChange({ title: e.target.value })} />}</Field>
      {items.length === 0 ? (
        <p className="rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">هنوز حامی یا نمایه‌ای اضافه نشده است.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map((p, i) => {
            const n = (i + 1).toLocaleString("fa-IR");
            const src = p.fileId ? (previews[p.fileId] ?? `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${p.fileId}`) : null;
            return (
              <li key={i} className="flex flex-wrap items-start gap-3 rounded-xl border border-border p-3">
                <div className="flex flex-col items-center gap-1.5">
                  <span className="grid h-14 w-24 place-items-center overflow-hidden rounded-lg border border-border bg-white p-1.5 text-muted-foreground">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt="" className="max-h-full max-w-full object-contain" />
                    ) : (
                      <ImagePlus aria-hidden className="size-6" />
                    )}
                  </span>
                  <label className="cursor-pointer text-xs text-primary underline">
                    {uploading === i ? "در حال بارگذاری…" : p.fileId ? "تعویض لوگو" : "افزودن لوگو"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      aria-label={`لوگوی حامی ${n}`}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setUploading(i);
                        void uploadFile(slug, f, "news_image")
                          .then(
                            (m) => {
                              setPreviews((x) => ({ ...x, [m.id]: URL.createObjectURL(f) }));
                              setItem(i, { fileId: m.id });
                            },
                            (err) => toast(errorMessage(err)),
                          )
                          .finally(() => setUploading(null));
                      }}
                    />
                  </label>
                  {p.fileId && (
                    <button type="button" className="cursor-pointer text-xs text-danger" onClick={() => setItem(i, { fileId: null })}>
                      حذف لوگو
                    </button>
                  )}
                </div>
                <div className="grid min-w-0 flex-1 gap-2">
                  <Input aria-label={`نام حامی ${n}`} placeholder="نام (مثلاً: پایگاه استنادی علوم جهان اسلام - ISC)" value={p.name} maxLength={120} aria-invalid={!p.name.trim() || undefined} onChange={(e) => setItem(i, { name: e.target.value })} />
                  <Input aria-label={`پیوند حامی ${n}`} dir="ltr" type="url" placeholder="https://… (اختیاری)" value={p.link ?? ""} maxLength={500} onChange={(e) => setItem(i, { link: e.target.value || undefined })} />
                </div>
                <div className="flex items-center gap-1">
                  <IconButton label={`بالاتر بردن حامی ${n}`} disabled={i === 0} onClick={() => swap(i, i - 1)}>
                    <ArrowUp aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`پایین‌تر بردن حامی ${n}`} disabled={i === items.length - 1} onClick={() => swap(i, i + 1)}>
                    <ArrowDown aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`حذف حامی ${n}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden className="size-4 text-danger" />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <Button size="sm" variant="secondary" className="self-start" disabled={items.length >= 40} onClick={() => setItems([...items, { name: "", fileId: null }])}>
        <Plus aria-hidden className="size-4" />
        افزودن حامی
      </Button>
    </div>
  );
}

type Download = DownloadsPageSection["items"][number];
const ACCEPT_DOC = ".pdf,.docx,.xlsx,.png,.jpg,.jpeg";
const KIND: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
  "image/png": "تصویر",
  "image/jpeg": "تصویر",
};

function DownloadsEditor({ s, slug, files, onChange }: { s: DownloadsPageSection; slug: string; files: FileMeta; onChange: (p: Partial<DownloadsPageSection>) => void }) {
  const toast = useToast();
  // files uploaded in this visit (saved ones come with the event)
  const [meta, setMeta] = useState<FileMeta>({});
  const [busy, setBusy] = useState<number | "new" | null>(null);
  const items = s.items;
  const setItems = (next: Download[]) => onChange({ items: next });
  const setItem = (i: number, p: Partial<Download>) => setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const swap = (i: number, j: number) => {
    const next = [...items];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setItems(next);
  };
  const upload = (f: File, at: number | "new") => {
    setBusy(at);
    void uploadFile(slug, f, "news_attachment")
      .then(
        (m) => {
          setMeta((x) => ({ ...x, [m.id]: { mimeType: m.mimeType, sizeBytes: m.sizeBytes } }));
          if (at === "new") setItems([...items, { name: f.name.replace(/\.[^.]+$/, ""), fileId: m.id }]);
          else setItem(at, { fileId: m.id });
        },
        (err) => toast(errorMessage(err)),
      )
      .finally(() => setBusy(null));
  };
  const info = (id: string) => {
    const m = meta[id] ?? files[id];
    return m ? `${KIND[m.mimeType] ?? "فایل"} · ${fmtBytes(m.sizeBytes)}` : "فایل بارگذاری‌شده";
  };
  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 py-3">
      <Field label="عنوان بخش">{(p) => <Input {...p} value={s.title ?? ""} maxLength={120} placeholder="فایل‌ها" onChange={(e) => onChange({ title: e.target.value })} />}</Field>
      {items.length === 0 ? (
        <p className="rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">هنوز فایلی اضافه نشده است.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map((d, i) => {
            const n = (i + 1).toLocaleString("fa-IR");
            return (
              <li key={i} className="flex flex-wrap items-start gap-3 rounded-xl border border-border p-3">
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                  <Input aria-label={`نام فایل ${n}`} placeholder="نامی که نمایش داده می‌شود (مثلاً: قالب نگارش مقاله)" value={d.name} maxLength={160} aria-invalid={!d.name.trim() || undefined} onChange={(e) => setItem(i, { name: e.target.value })} />
                  <Input aria-label={`یادداشت فایل ${n}`} placeholder="یادداشت (اختیاری؛ مثلاً: نسخه ۱۴۰۵)" value={d.note ?? ""} maxLength={160} onChange={(e) => setItem(i, { note: e.target.value || undefined })} />
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:col-span-2">
                    {info(d.fileId)}
                    <label className="cursor-pointer text-primary underline">
                      {busy === i ? "در حال بارگذاری…" : "تعویض فایل"}
                      <input
                        type="file"
                        accept={ACCEPT_DOC}
                        className="sr-only"
                        aria-label={`تعویض فایل ${n}`}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) upload(f, i);
                        }}
                      />
                    </label>
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <IconButton label={`بالاتر بردن فایل ${n}`} disabled={i === 0} onClick={() => swap(i, i - 1)}>
                    <ArrowUp aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`پایین‌تر بردن فایل ${n}`} disabled={i === items.length - 1} onClick={() => swap(i, i + 1)}>
                    <ArrowDown aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`حذف فایل ${n}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden className="size-4 text-danger" />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <label className={`inline-flex h-9 w-fit cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border px-3 text-sm hover:border-primary/50 ${items.length >= 20 ? "pointer-events-none opacity-50" : ""}`}>
        <FileUp aria-hidden className="size-4" />
        {busy === "new" ? "در حال بارگذاری…" : "افزودن فایل"}
        <input
          type="file"
          accept={ACCEPT_DOC}
          className="sr-only"
          aria-label="افزودن فایل برای دانلود"
          disabled={items.length >= 20}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) upload(f, "new");
            e.target.value = "";
          }}
        />
      </label>
      <p className="-mt-2 text-xs text-muted-foreground">PDF، Word، Excel یا تصویر؛ حداکثر ۲۰ مگابایت. این فایل‌ها برای همه قابل دانلودند.</p>
    </div>
  );
}

type Announcement = AnnouncementsPageSection["items"][number];

function AnnouncementsEditor({ s, slug, eventId, onChange }: { s: AnnouncementsPageSection; slug: string; eventId: string; onChange: (p: Partial<AnnouncementsPageSection>) => void }) {
  const toast = useToast();
  const uid = useId();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState<number | null>(null);
  const items = s.items;
  const setItems = (next: Announcement[]) => onChange({ items: next });
  const setItem = (i: number, p: Partial<Announcement>) => setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const swap = (i: number, j: number) => {
    const next = [...items];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setItems(next);
  };
  const today = day(new Date().toISOString());
  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 py-3">
      <Field label="عنوان بخش">{(p) => <Input {...p} value={s.title ?? ""} maxLength={120} placeholder="اطلاعیه‌ها" onChange={(e) => onChange({ title: e.target.value })} />}</Field>
      {/* the newest goes on top, the way visitors read announcements */}
      <Button size="sm" variant="secondary" className="self-start" disabled={items.length >= 30} onClick={() => setItems([{ title: "", date: today, fileId: null }, ...items])}>
        <Plus aria-hidden className="size-4" />
        اطلاعیه‌ی تازه (بالای فهرست)
      </Button>
      {items.length === 0 ? (
        <p className="rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">هنوز اطلاعیه‌ای ندارد.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map((a, i) => {
            const n = (i + 1).toLocaleString("fa-IR");
            const src = a.fileId ? (previews[a.fileId] ?? `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${a.fileId}`) : null;
            return (
              <li key={i} className="flex flex-col gap-2 rounded-xl border border-border p-3">
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem_auto]">
                  <Input aria-label={`عنوان اطلاعیه ${n}`} placeholder="عنوان (مثلاً: تمدید مهلت ارسال مقاله)" value={a.title} maxLength={200} aria-invalid={!a.title.trim() || undefined} onChange={(e) => setItem(i, { title: e.target.value })} />
                  <div>
                    <label htmlFor={`${uid}-d${i}`} className="sr-only">
                      تاریخ اطلاعیه {n}
                    </label>
                    <JalaliDateInput id={`${uid}-d${i}`} aria-invalid={!a.date || undefined} value={a.date} onChange={(d) => setItem(i, { date: d })} />
                  </div>
                  <div className="flex items-center gap-1">
                    <IconButton label={`بالاتر بردن اطلاعیه ${n}`} disabled={i === 0} onClick={() => swap(i, i - 1)}>
                      <ArrowUp aria-hidden className="size-4" />
                    </IconButton>
                    <IconButton label={`پایین‌تر بردن اطلاعیه ${n}`} disabled={i === items.length - 1} onClick={() => swap(i, i + 1)}>
                      <ArrowDown aria-hidden className="size-4" />
                    </IconButton>
                    <IconButton label={`حذف اطلاعیه ${n}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                      <Trash2 aria-hidden className="size-4 text-danger" />
                    </IconButton>
                  </div>
                </div>
                <Textarea aria-label={`متن اطلاعیه ${n}`} placeholder="متن اطلاعیه (اختیاری)" value={a.body ?? ""} maxLength={2000} className="min-h-24" onChange={(e) => setItem(i, { body: e.target.value || undefined })} />
                <div className="flex flex-wrap items-center gap-3">
                  {src && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} alt="" className="h-16 w-auto rounded-lg border border-border object-cover" />
                  )}
                  <label className="cursor-pointer text-sm text-primary underline">
                    {uploading === i ? "در حال بارگذاری…" : a.fileId ? "تعویض پوستر" : "افزودن پوستر (اختیاری)"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      aria-label={`پوستر اطلاعیه ${n}`}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setUploading(i);
                        void uploadFile(slug, f, "news_image")
                          .then(
                            (m) => {
                              setPreviews((x) => ({ ...x, [m.id]: URL.createObjectURL(f) }));
                              setItem(i, { fileId: m.id });
                            },
                            (err) => toast(errorMessage(err)),
                          )
                          .finally(() => setUploading(null));
                      }}
                    />
                  </label>
                  {a.fileId && (
                    <button type="button" className="cursor-pointer text-sm text-danger" onClick={() => setItem(i, { fileId: null })}>
                      حذف پوستر
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function TextEditor({ s, onChange }: { s: TextPageSection; onChange: (p: Partial<TextPageSection>) => void }) {
  const bodyId = useId();
  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 py-3">
      <Field label="عنوان بخش" hint="اختیاری؛ مثلاً «محورهای همایش» یا «فراخوان».">
        {(p) => <Input {...p} value={s.title ?? ""} maxLength={120} onChange={(e) => onChange({ title: e.target.value })} />}
      </Field>
      <div className="flex flex-col gap-1.5">
        <span id={bodyId} className="text-sm font-medium">
          متن
        </span>
        <RichText id={`${bodyId}-body`} labelledBy={bodyId} value={s.html} onChange={(html) => onChange({ html })} />
      </div>
    </div>
  );
}
