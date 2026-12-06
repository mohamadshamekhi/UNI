"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FULL_BLEED } from "@uni/shared/ui/conference";
import { SectionPreview } from "./page-preview";
import { ArrowDown, ArrowRight, ArrowUp, Check, Loader2, Monitor, MonitorPlay, RotateCcw, Save, Smartphone, Tablet, BarChart3, CalendarClock, CalendarPlus, Download, Handshake, Image as ImageIcon, Images, Megaphone, MousePointerClick, Type, Users, List as ListIcon, type LucideIcon, ExternalLink, Eye, EyeOff, FileUp, GripVertical, ImagePlus, Plus, Rows3, Trash2, UserRound, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { api, errorMessage } from "@uni/shared/api";
import { fmtBytes } from "@uni/shared/format";
import { Button } from "@uni/shared/ui/button";
import { Field, Input, Select, Textarea } from "@uni/shared/ui/field";
import { JalaliDateInput } from "@uni/shared/ui/jalali-date-input";
import { useToast } from "@uni/shared/ui/toast";
import type { TextPageSection, AnnouncementsPageSection, BannerPageSection, BuiltinPageSection, CtaPageSection, LinksPageSection, StatsPageSection, DatesPageSection, DownloadsPageSection, EventDetail, EventPage, EventPageSection, PageRow, PeoplePageSection, RowBackground, RowLayout, SectionAlign, SectionVariant, SliderPageSection, SponsorsPageSection } from "@uni/shared/types";
import { RichText } from "@/components/news/rich-text";
import { uploadFile } from "@/components/news/upload";

/**
 * Conference page builder: the organiser lays the page out as rows. Each row is a full-width band
 * with one to three columns (and a background); sections are dragged — or moved with the buttons
 * and the «جابه‌جایی به» list — into any column, in any order. The map mirrors the site: the first
 * column is the right one, as on the page.
 */

const LAYOUTS: { key: RowLayout; label: string; cols: number[]; grid: string }[] = [
  { key: "1", label: "یک ستون", cols: [1], grid: "" },
  { key: "1-1", label: "دو ستون برابر", cols: [1, 1], grid: "@xl:grid-cols-2" },
  { key: "2-1", label: "پهن و باریک", cols: [2, 1], grid: "@xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" },
  { key: "1-2", label: "باریک و پهن", cols: [1, 2], grid: "@xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" },
  { key: "1-1-1", label: "سه ستون", cols: [1, 1, 1], grid: "@3xl:grid-cols-3" },
  { key: "1-2-1", label: "ستون اصلی میان دو ستون کناری", cols: [1, 2, 1], grid: "@3xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]" },
];
const layoutOf = (l: RowLayout) => LAYOUTS.find((x) => x.key === l)!;
const BACKGROUNDS: { key: RowBackground; label: string }[] = [
  { key: "none", label: "بدون زمینه" },
  { key: "soft", label: "زمینه‌ی ملایم" },
  { key: "brand", label: "زمینه‌ی رنگی (رنگ دانشگاه)" },
];
/** the row's background as the site draws it, behind each section's preview */
const BAND: Record<RowBackground, string> = { none: "bg-background", soft: "bg-muted/50", brand: "hero-band text-white [&_section]:text-foreground" };
/** column names as seen on the page (right to left) */
const colName = (n: number, c: number) => (n === 1 ? "" : n === 2 ? ["ستون راست", "ستون چپ"][c]! : ["ستون راست", "ستون وسط", "ستون چپ"][c]!);
const fa = (n: number) => n.toLocaleString("fa-IR");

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
  stats: "آمار (اعداد بزرگ)",
  links: "پیوندها (منوی کناری)",
  slider: "اسلایدر تصاویر",
  cta: "دعوت به اقدام",
};

/** Sections organisers can add; the event's own blocks are always there already. */
type AddableType = "banner" | "slider" | "dates" | "people" | "sponsors" | "downloads" | "announcements" | "text" | "stats" | "cta" | "links";
const ADDABLE: { type: AddableType; label: string; hint: string; icon: LucideIcon }[] = [
  { type: "banner", label: "بنر", hint: "تصویر عریض با زیرعنوان", icon: ImageIcon },
  { type: "slider", label: "اسلایدر", hint: "چند تصویر با گردش خودکار", icon: Images },
  { type: "stats", label: "آمار", hint: "۱۲۰ مقاله، ۴۰ سخنران…", icon: BarChart3 },
  { type: "dates", label: "تاریخ‌های مهم", hint: "جدول زمانی مهلت‌ها", icon: CalendarClock },
  { type: "people", label: "سخنرانان", hint: "عکس، نام و سمت", icon: Users },
  { type: "text", label: "متن آزاد", hint: "محورها، متن فراخوان…", icon: Type },
  { type: "announcements", label: "اطلاعیه‌ها", hint: "خبر، تمدید مهلت، پوستر", icon: Megaphone },
  { type: "downloads", label: "فایل‌ها", hint: "قالب مقاله، پوستر…", icon: Download },
  { type: "sponsors", label: "حامیان", hint: "ردیف لوگوها", icon: Handshake },
  { type: "cta", label: "دعوت به اقدام", hint: "عنوان، یک خط و یک دکمه", icon: MousePointerClick },
  { type: "links", label: "پیوندها", hint: "منوی کناری، دسترسی سریع", icon: ListIcon },
];

const ADDED: EventPageSection["type"][] = ["banner", "slider", "dates", "people", "sponsors", "downloads", "announcements", "text", "stats", "cta", "links"];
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
const newId = (p = "s") => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const without = (rows: PageRow[], id: string) => rows.map((r) => ({ ...r, columns: r.columns.map((c) => c.filter((x) => x !== id)) }));
/** the page as it is without the organiser's changes */
const defaultRows = (sections: EventPageSection[]): PageRow[] => {
  const id = (t: string) => sections.find((s) => s.type === t)!.id;
  return [
    { id: "r-hero", layout: "1", columns: [[id("header")]] },
    { id: "r-main", layout: "2-1", columns: [[id("cover"), id("details"), id("description")], [id("registration")]] },
  ];
};

/** a fresh section of a kind, with a sensible start */
const newSection = (type: AddableType): EventPageSection => {
  const id = newId();
  switch (type) {
    case "slider":
      return { id, type, title: "", items: [], fit: "cover", ratio: "16-9", autoplay: 6 };
    case "dates":
      return { id, type, title: "تاریخ‌های مهم", rows: [] };
    case "people":
      return { id, type, title: "سخنرانان", items: [] };
    case "sponsors":
      return { id, type, title: "حامیان و نمایه‌ها", items: [] };
    case "downloads":
      return { id, type, title: "فایل‌ها", items: [] };
    case "announcements":
      return { id, type, title: "اطلاعیه‌ها", items: [] };
    case "text":
      return { id, type, title: "", html: "" };
    case "stats":
      return { id, type, title: "در یک نگاه", items: [{ value: "", label: "" }] };
    case "cta":
      return { id, type, title: "", target: "register", align: "center" };
    case "links":
      return { id, type, title: "دسترسی سریع", items: [{ label: "", url: "" }] };
    default:
      return { id, type: "banner", fileId: null, size: "tall" };
  }
};

/** the desktop width the canvas draws the page at */
const SITE_WIDTH = 1440;

/** where a section can go: a column of a row, or a new row at the end */
type Spot = { row: number; col: number } | "new";

export function PageBuilder({ slug, eventId, page, portalUrl, disabled, dates, files = {} }: { slug: string; eventId: string; page: EventPage; portalUrl: string; disabled?: boolean; dates: EventDates; files?: FileMeta }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [sections, setSections] = useState<EventPageSection[]>(page.sections);
  const [rows, setRows] = useState<PageRow[]>(() => page.rows ?? defaultRows(page.sections));
  const [selected, setSelected] = useState<{ kind: "section" | "row"; id: string } | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const paletteId = useId();
  // the canvas draws the page at a real desktop width and scales it down to fit, so widths and
  // breakpoints match the site
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setScale(Math.min(1, (entry?.contentRect.width ?? SITE_WIDTH) / SITE_WIDTH)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [preview, setPreview] = useState<null | "desktop" | "tablet" | "mobile">(null);
  const frame = useRef<HTMLIFrameElement>(null);
  // the preview frame shows the unsaved draft: send it when the frame is ready and on every change
  useEffect(() => {
    if (!preview) return;
    const send = () => frame.current?.contentWindow?.postMessage({ type: "event-page-draft", page: { sections, rows } }, window.location.origin);
    send();
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data?.type === "event-page-preview-ready") send();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreview(null);
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onKey);
    };
  }, [preview, sections, rows]);
  // the event as the site sees it, for the hero, details and description previews
  const detail = useQuery({ queryKey: ["event-public", slug, eventId], queryFn: () => api<EventDetail>(`/v1/events/${eventId}`, { tenant: slug }), retry: false });
  const [dirty, setDirty] = useState(false);

  const headerId = sections.find((s) => s.type === "header")?.id;
  const isHero = (r: PageRow) => !!headerId && r.columns.some((c) => c.includes(headerId));
  const byId = new Map(sections.map((s) => [s.id, s] as const));

  const commit = (s: EventPageSection[], r: PageRow[]) => {
    setSections(s);
    setRows(r);
    setDirty(true);
  };
  const patch = (id: string, p: Partial<EventPageSection>) => commit(sections.map((s) => (s.id === id ? ({ ...s, ...p } as EventPageSection) : s)), rows);

  /** put a section into a spot, before `before` (or at the end of the column); `new:<type>` is a fresh one from the palette */
  const place = (id: string, spot: Spot, before?: string | null) => {
    let list = sections;
    if (id.startsWith("new:")) {
      const s = newSection(id.slice(4) as AddableType);
      list = [...sections, s];
      id = s.id;
      setSelected({ kind: "section", id: s.id });
    }
    let next = without(rows, id);
    if (spot === "new") next = [...next, { id: newId("r"), layout: "1", columns: [[id]] }];
    else
      next = next.map((r, ri) => {
        if (ri !== spot.row) return r;
        return {
          ...r,
          columns: r.columns.map((c, ci) => {
            if (ci !== spot.col) return c;
            const at = before ? c.indexOf(before) : -1;
            return at < 0 ? [...c, id] : [...c.slice(0, at), id, ...c.slice(at)];
          }),
        };
      });
    commit(list, next);
  };
  const shift = (ri: number, ci: number, i: number, dir: -1 | 1) => {
    const col = [...rows[ri]!.columns[ci]!];
    const j = i + dir;
    if (j < 0 || j >= col.length) return;
    [col[i], col[j]] = [col[j]!, col[i]!];
    commit(sections, rows.map((r, x) => (x === ri ? { ...r, columns: r.columns.map((c, y) => (y === ci ? col : c)) } : r)));
  };
  const setRow = (ri: number, p: Partial<PageRow>) => commit(sections, rows.map((r, x) => (x === ri ? { ...r, ...p } : r)));
  /** fewer columns: the dropped columns' sections join the last one kept */
  const setLayout = (ri: number, layout: RowLayout) => {
    const n = layoutOf(layout).cols.length;
    const cols: string[][] = Array.from({ length: n }, () => []);
    rows[ri]!.columns.forEach((c, i) => cols[Math.min(i, n - 1)]!.push(...c));
    setRow(ri, { layout, columns: cols });
  };
  const moveRow = (ri: number, dir: -1 | 1) => {
    const j = ri + dir;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[ri], next[j]] = [next[j]!, next[ri]!];
    commit(sections, next);
  };
  const addRow = () => commit(sections, [...rows, { id: newId("r"), layout: "1-1", columns: [[], []] }]);
  const removeRow = (ri: number) => commit(sections, rows.filter((_, x) => x !== ri));
  /** delete: added sections go for good (after a confirm); the event's own blocks leave the page and can come back */
  const drop = (s: EventPageSection) => {
    if (isBuiltin(s)) {
      patch(s.id, { hidden: true });
      setSelected(null);
    } else if (window.confirm(`«${LABEL[s.type].replace(/ \(.*\)$/, "")}» و محتوایش حذف شود؟`)) remove(s.id);
  };
  const remove = (id: string) => {
    commit(sections.filter((s) => s.id !== id), without(rows, id));
    setSelected(null);
  };

  /** every column a section can be moved to, named as on the page */
  const spots = rows.flatMap((r, ri) => (isHero(r) ? [] : r.columns.map((_, ci) => ({ value: `${ri}:${ci}`, label: `ردیف ${fa(ri + 1)}${r.columns.length > 1 ? ` · ${colName(r.columns.length, ci)}` : ""}` }))));

  const save = async () => {
    const incomplete = sections.some((s) => s.type === "dates" && s.rows.some((r) => !r.label.trim() || !r.date));
    if (incomplete) return toast("هر ردیف «تاریخ‌های مهم» باید عنوان و تاریخ داشته باشد.");
    if (sections.some((s) => s.type === "people" && s.items.some((p) => !p.name.trim()))) return toast("نام هر سخنران یا دبیر را بنویسید.");
    if (sections.some((s) => s.type === "people" && s.items.some((p) => p.link && !/^https?:\/\/\S+$/.test(p.link)))) return toast("پیوند سخنران باید با http:// یا https:// شروع شود.");
    if (sections.some((s) => s.type === "downloads" && s.items.some((d) => !d.name.trim()))) return toast("برای هر فایل یک نام بنویسید.");
    if (sections.some((s) => s.type === "announcements" && s.items.some((a) => !a.title.trim() || !a.date))) return toast("هر اطلاعیه باید عنوان و تاریخ داشته باشد.");
    if (sections.some((s) => s.type === "sponsors" && s.items.some((p) => !p.name.trim()))) return toast("نام هر حامی را بنویسید؛ برای کسانی که تصویر را نمی‌بینند هم خوانده می‌شود.");
    if (sections.some((s) => s.type === "sponsors" && s.items.some((p) => p.link && !/^https?:\/\/\S+$/.test(p.link)))) return toast("پیوند حامی باید با http:// یا https:// شروع شود.");
    if (sections.some((s) => s.type === "slider" && s.items.some((p) => p.link && !/^https?:\/\/\S+$/.test(p.link)))) return toast("پیوند اسلاید باید با http:// یا https:// شروع شود.");
    if (sections.some((s) => s.type === "stats" && s.items.some((it) => !it.value.trim() || !it.label.trim()))) return toast("هر عدد «آمار» باید مقدار و عنوان داشته باشد.");
    if (sections.some((s) => s.type === "cta" && !s.title.trim())) return toast("برای «دعوت به اقدام» یک عنوان بنویسید.");
    if (sections.some((s) => s.type === "links" && s.items.some((l) => !l.label.trim() || !/^https?:\/\/\S+$/.test(l.url)))) return toast("هر پیوند باید عنوان و نشانی‌ای داشته باشد که با http:// یا https:// شروع شود.");
    if (sections.some((s) => s.type === "banner" && s.link && !/^https?:\/\/\S+$/.test(s.link))) return toast("پیوند بنر باید با http:// یا https:// شروع شود.");
    if (sections.some((s) => s.type === "cta" && s.target === "link" && !/^https?:\/\/\S+$/.test(s.link ?? ""))) return toast("نشانی دکمه‌ی «دعوت به اقدام» باید با http:// یا https:// شروع شود.");
    setSaving(true);
    try {
      // empty rows show nothing; they are dropped rather than saved
      const kept = rows.filter((r) => r.columns.some((c) => c.length));
      // blank words mean "the default", not an empty label
      const clean = sections.map((s) => {
        const c: Record<string, unknown> = { ...s, area: undefined };
        for (const k of ["title", "subtitle", "primaryLabel", "secondaryLabel", "eyebrow", "intro"]) if (typeof c[k] === "string" && !(c[k] as string).trim() && (k !== "title" || isBuiltin(s))) c[k] = undefined;
        return c;
      });
      await api(`/v1/admin/events/${eventId}`, { method: "PATCH", tenant: slug, body: { page: { sections: clean, rows: kept } } });
      await qc.invalidateQueries({ queryKey: ["event-admin", slug, eventId] });
      setRows(kept);
      setDirty(false);
      toast("صفحه همایش ذخیره شد.");
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  // Ctrl/⌘+S saves the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty && !saving) void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const reset = () => {
    if (!window.confirm("چیدمان به حالت پیش‌فرض برگردد؟ بخش‌های افزوده (مثل بنر) حذف می‌شوند.")) return;
    const kept = sections.filter(isBuiltin).map((s) => ({ ...s, hidden: false }));
    commit(kept, defaultRows(kept));
  };

  /** where a section sits: row, column, index */
  const locate = (id: string) => {
    for (let ri = 0; ri < rows.length; ri++)
      for (let ci = 0; ci < rows[ri]!.columns.length; ci++) {
        const i = rows[ri]!.columns[ci]!.indexOf(id);
        if (i >= 0) return { ri, ci, i, count: rows[ri]!.columns[ci]!.length };
      }
    return null;
  };
  const selectedSection = selected?.kind === "section" ? byId.get(selected.id) : undefined;
  const selectedRow = selected?.kind === "row" ? rows.findIndex((r) => r.id === selected.id) : -1;
  const dropTarget = (ri: number, ci: number, before?: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (drag && drag !== before && !isHero(rows[ri]!)) e.preventDefault();
    },
    onDrop: (e: React.DragEvent) => {
      if (!drag || isHero(rows[ri]!)) return;
      e.preventDefault();
      e.stopPropagation();
      place(drag, { row: ri, col: ci }, before);
      setDrag(null);
    },
  });

  /** one section on the canvas: the real component, outlined on hover, a small toolbar, a click opens its settings */
  const block = (s: EventPageSection, ri: number, ci: number, i: number, count: number) => {
    const on = selected?.kind === "section" && selected.id === s.id;
    return (
      <div
        key={s.id}
        role="button"
        tabIndex={0}
        aria-label={`ویرایش «${LABEL[s.type]}»`}
        aria-pressed={on}
        draggable={s.type !== "header" && !disabled}
        onDragStart={(e) => {
          e.dataTransfer.setData("text/plain", s.id);
          e.dataTransfer.effectAllowed = "move";
          setDrag(s.id);
        }}
        onDragEnd={() => setDrag(null)}
        {...dropTarget(ri, ci, s.id)}
        onClick={(e) => {
          e.stopPropagation();
          setSelected({ kind: "section", id: s.id });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setSelected({ kind: "section", id: s.id });
          }
        }}
        className={`group/sec relative min-w-0 cursor-pointer rounded-[1.25rem] outline-offset-4 transition-[outline-color,opacity] focus-visible:outline-2 focus-visible:outline-primary ${on ? "outline-2 outline-primary" : "outline-2 outline-transparent hover:outline-primary/40"} ${drag === s.id ? "opacity-40" : ""}`}
      >
        {/* the toolbar floats on the block's top edge */}
        <div onClick={(e) => e.stopPropagation()} className={`absolute -top-4 end-3 z-20 flex items-center gap-0.5 rounded-full bg-card px-1.5 py-0.5 text-foreground shadow-[0_10px_24px_-12px_rgb(15_23_42/0.5)] ring-1 ring-border transition-opacity ${on ? "opacity-100" : "opacity-0 group-hover/sec:opacity-100 group-focus-within/sec:opacity-100"}`}>
          {s.type !== "header" && <GripVertical aria-hidden className="size-4 cursor-grab text-muted-foreground" />}
          <span className="px-1.5 text-xs font-bold whitespace-nowrap">
            {LABEL[s.type].replace(/ \(.*\)$/, "")}
            {s.hidden && <span className="ms-1 font-normal text-muted-foreground">(پنهان)</span>}
          </span>
          {s.type !== "header" && (
            <>
              <IconButton label={`بالاتر بردن «${LABEL[s.type]}»`} disabled={i === 0} onClick={() => shift(ri, ci, i, -1)}>
                <ArrowUp aria-hidden className="size-3.5" />
              </IconButton>
              <IconButton label={`پایین‌تر بردن «${LABEL[s.type]}»`} disabled={i === count - 1} onClick={() => shift(ri, ci, i, 1)}>
                <ArrowDown aria-hidden className="size-3.5" />
              </IconButton>
            </>
          )}
          <IconButton label={s.hidden ? `نمایش «${LABEL[s.type]}»` : `پنهان کردن «${LABEL[s.type]}»`} pressed={!!s.hidden} onClick={() => patch(s.id, { hidden: !s.hidden })}>
            {s.hidden ? <EyeOff aria-hidden className="size-3.5" /> : <Eye aria-hidden className="size-3.5" />}
          </IconButton>
          <IconButton label={isBuiltin(s) ? `برداشتن «${LABEL[s.type]}» از صفحه` : `حذف «${LABEL[s.type]}»`} onClick={() => drop(s)}>
            <Trash2 aria-hidden className="size-3.5 text-danger" />
          </IconButton>
        </div>
        {s.hidden ? (
          // off the page: a slim strip to bring it back, so the canvas stays what the site shows
          <div className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-border bg-muted/40 px-4 py-3 text-sm">
            <EyeOff aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 text-muted-foreground">
              «{LABEL[s.type].replace(/ \(.*\)$/, "")}» در سایت نمایش داده نمی‌شود
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={(e) => {
                e.stopPropagation();
                patch(s.id, { hidden: false });
              }}
            >
              بازگرداندن
            </Button>
          </div>
        ) : (
          <div inert className="pointer-events-none select-none">
            <SectionPreview s={s} e={detail.data} slug={slug} eventId={eventId} files={files} />
          </div>
        )}
      </div>
    );
  };

  const at = selectedSection ? locate(selectedSection.id) : null;
  const r = selectedRow >= 0 ? rows[selectedRow]! : null;

  return (
    <div className="flex flex-col gap-5" data-guide="event-page-builder" data-wide-page>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm leading-7 text-muted-foreground">
          صفحه همان‌طور که در سایت دیده می‌شود جلوی شماست. اجزا را از جعبه‌ی «اجزای صفحه» به هر ستونی بکشید، روی هر بخش بزنید تا تنظیمات و محتوایش کنارش باز شود، و با نشان «ردیف» بالای هر ردیف ستون‌ها، زمینه و عرض آن را تعیین کنید.
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setPreview("desktop")} className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-on-primary hover:opacity-90">
            <MonitorPlay aria-hidden className="size-4" />
            پیش‌نمایش
          </button>
          <a href={`${portalUrl}/${slug}/events/${eventId}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-sm hover:bg-muted/60">
            <ExternalLink aria-hidden className="size-4" />
            مشاهده در سایت
          </a>
        </div>
      </div>

      <fieldset disabled={disabled} className="flex flex-col gap-4">
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          {/* the canvas: the page as the site draws it */}
          <div className="flex min-w-0 flex-col gap-4">
            <div className="overflow-hidden rounded-2xl border border-border bg-background shadow-[0_24px_60px_-40px_rgb(15_23_42/0.5)]" onClick={() => setSelected(null)}>
              <div aria-hidden className="flex items-center gap-2 border-b border-border bg-muted/60 px-4 py-2.5">
                <span className="size-2.5 rounded-full bg-rose-400/80" />
                <span className="size-2.5 rounded-full bg-amber-400/80" />
                <span className="size-2.5 rounded-full bg-emerald-400/80" />
                <span dir="ltr" className="ms-3 truncate rounded-full bg-card px-3 py-0.5 text-xs text-muted-foreground ring-1 ring-border">
                  {portalUrl.replace(/^https?:\/\//, "")}/{slug}/events/{eventId.slice(0, 8)}…
                </span>
              </div>
              <div ref={stage} className="relative">
              <ol data-guide="event-page-rows" style={{ width: SITE_WIDTH, zoom: scale }}>
                {rows.map((row, ri) => {
                  const hero = isHero(row);
                  const l = layoutOf(row.layout);
                  const on = selected?.kind === "row" && selected.id === row.id;
                  return (
                    <li key={row.id} className={`group/row relative @container ${BAND[row.background ?? "none"]} ${on ? "outline-2 -outline-offset-2 outline-primary" : ""}`}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected({ kind: "row", id: row.id });
                        }}
                        className={`absolute top-2 start-2 z-20 inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-foreground shadow ring-1 ring-border transition-opacity focus-visible:opacity-100 ${on ? "opacity-100" : "opacity-0 group-hover/row:opacity-100"}`}
                      >
                        <Rows3 aria-hidden className="size-3.5 text-primary" />
                        ردیف {fa(ri + 1)}
                        <span className="font-normal text-muted-foreground">· {hero ? "سربرگ" : l.label}</span>
                      </button>
                      <div
                        className={`grid items-start gap-8 ${hero ? "p-0 [&>div>div>section]:rounded-none" : row.width === "full" && row.columns.flat().every((id) => byId.get(id)?.type === "banner") ? `${(row.background ?? "none") === "none" ? "" : "py-10"} ${FULL_BLEED}` : row.width === "full" ? "px-10 py-10" : "mx-auto max-w-6xl px-8 py-10"} ${l.grid}`}
                      >
                        {row.columns.map((col, ci) => {
                          const items = col.map((id) => byId.get(id)).filter((s): s is EventPageSection => !!s);
                          return (
                            <div key={ci} {...dropTarget(ri, ci)} className={`flex min-h-24 min-w-0 flex-col gap-6 rounded-2xl ${drag && !hero ? "outline-2 outline-offset-4 outline-dashed outline-primary/40" : ""}`}>
                              {items.length === 0 ? (
                                <p className="grid flex-1 place-items-center rounded-2xl border-2 border-dashed border-border/80 bg-card/40 px-3 py-8 text-center text-xs text-muted-foreground">
                                  {row.columns.length > 1 ? `${colName(row.columns.length, ci)} — ` : ""}جزئی را اینجا بکشید
                                </p>
                              ) : (
                                items.map((s, i) => block(s, ri, ci, i, items.length))
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </li>
                  );
                })}
              </ol>
              </div>
              {/* dropping here starts a new row at the end of the page */}
              <div
                onDragOver={(e) => {
                  if (drag) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (!drag) return;
                  e.preventDefault();
                  place(drag, "new");
                  setDrag(null);
                }}
                className={`m-4 grid place-items-center rounded-2xl border-2 border-dashed px-4 py-6 text-center text-sm transition-colors ${drag ? "border-primary/60 bg-primary/5 text-primary" : "border-border text-muted-foreground"}`}
              >
                {drag ? "برای ساختن ردیف تازه اینجا رها کنید" : "برای ردیف تازه، جزئی را اینجا بکشید"}
              </div>
            </div>
            <Button variant="secondary" className="self-start" onClick={addRow}>
              <Rows3 aria-hidden className="size-4" />
              ردیف خالی تازه
            </Button>
          </div>

          {/* side panel: the components, or the settings of what is selected */}
          <aside aria-labelledby={paletteId} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto" data-guide="event-page-add">
            {selected && (selectedSection || r) ? (
              <>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setSelected(null)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
                    <ArrowRight aria-hidden className="size-3.5" />
                    اجزای صفحه
                  </button>
                </div>
                <h3 id={paletteId} className="px-1 text-base font-black">
                  {selectedSection ? LABEL[selectedSection.type] : `ردیف ${fa(selectedRow + 1)}`}
                </h3>
                {selectedSection && at && (
                  <>
                    {selectedSection.type !== "header" && (
                      <div className="flex flex-wrap items-end gap-2 px-1">
                        <Field label="جای این بخش" className="min-w-40 flex-1">
                          {(p) => (
                            <Select {...p} value={`${at.ri}:${at.ci}`} onChange={(e) => place(selectedSection.id, e.target.value === "new" ? "new" : { row: +e.target.value.split(":")[0]!, col: +e.target.value.split(":")[1]! })}>
                              {spots.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                              <option value="new">ردیف تازه در انتها</option>
                            </Select>
                          )}
                        </Field>
                        <IconButton label="بالاتر" disabled={at.i === 0} onClick={() => shift(at.ri, at.ci, at.i, -1)}>
                          <ArrowUp aria-hidden className="size-4" />
                        </IconButton>
                        <IconButton label="پایین‌تر" disabled={at.i === at.count - 1} onClick={() => shift(at.ri, at.ci, at.i, 1)}>
                          <ArrowDown aria-hidden className="size-4" />
                        </IconButton>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 px-1">
                      <Button size="sm" variant="secondary" onClick={() => patch(selectedSection.id, { hidden: !selectedSection.hidden })}>
                        {selectedSection.hidden ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />}
                        {selectedSection.hidden ? "نمایش در سایت" : "پنهان کردن"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => drop(selectedSection)}>
                        <Trash2 aria-hidden className="size-4 text-danger" />
                        {isBuiltin(selectedSection) ? "برداشتن از صفحه" : "حذف بخش"}
                      </Button>
                    </div>
                    <div className="-mx-3 [&>*]:border-t [&>*]:border-border">
                      <Editor s={selectedSection} slug={slug} eventId={eventId} dates={dates} files={files} onChange={(p) => patch(selectedSection.id, p)} />
                    </div>
                  </>
                )}
                {r && (
                  <div className="flex flex-col gap-4 px-1">
                    {!isHero(r) && (
                      <>
                        <div className="flex flex-col gap-2">
                          <span className="text-sm font-medium">ستون‌ها</span>
                          <div role="radiogroup" aria-label="ستون‌های ردیف" className="grid grid-cols-3 gap-2">
                            {LAYOUTS.map((x) => (
                              <button
                                key={x.key}
                                type="button"
                                role="radio"
                                aria-checked={r.layout === x.key}
                                title={x.label}
                                onClick={() => setLayout(selectedRow, x.key)}
                                className={`flex flex-col gap-1.5 rounded-xl border p-2 text-[0.7rem] leading-4 ${r.layout === x.key ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}
                              >
                                <span aria-hidden className="flex h-6 gap-0.5">
                                  {x.cols.map((w, k) => (
                                    <span key={k} style={{ flexGrow: w }} className={`rounded-sm ${r.layout === x.key ? "bg-primary/70" : "bg-muted-foreground/30"}`} />
                                  ))}
                                </span>
                                {x.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <Field label="زمینه">
                          {(p) => (
                            <Select {...p} value={r.background ?? "none"} onChange={(e) => setRow(selectedRow, { background: e.target.value as RowBackground })}>
                              {BACKGROUNDS.map((b) => (
                                <option key={b.key} value={b.key}>
                                  {b.label}
                                </option>
                              ))}
                            </Select>
                          )}
                        </Field>
                        <Field label="عرض">
                          {(p) => (
                            <Select {...p} value={r.width ?? "contained"} onChange={(e) => setRow(selectedRow, { width: e.target.value as "contained" | "full" })}>
                              <option value="contained">داخل کادر صفحه</option>
                              <option value="full">تمام‌عرض (لبه تا لبه)</option>
                            </Select>
                          )}
                        </Field>
                      </>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" disabled={selectedRow === 0} onClick={() => moveRow(selectedRow, -1)}>
                        <ArrowUp aria-hidden className="size-4" />
                        بالاتر
                      </Button>
                      <Button size="sm" variant="secondary" disabled={selectedRow === rows.length - 1} onClick={() => moveRow(selectedRow, 1)}>
                        <ArrowDown aria-hidden className="size-4" />
                        پایین‌تر
                      </Button>
                      {!isHero(r) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={r.columns.some((c) => c.length)}
                          title={r.columns.some((c) => c.length) ? "اول بخش‌های این ردیف را جابه‌جا یا حذف کنید" : undefined}
                          onClick={() => {
                            removeRow(selectedRow);
                            setSelected(null);
                          }}
                        >
                          <Trash2 aria-hidden className="size-4 text-danger" />
                          حذف ردیف
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <h3 id={paletteId} className="px-1 text-sm font-bold">
                  اجزای صفحه
                </h3>
                <p className="px-1 text-xs leading-6 text-muted-foreground">هر جزء را بکشید و در ستون دلخواه رها کنید، یا رویش بزنید تا در ردیفی تازه پایین صفحه اضافه شود.</p>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2">
                  {ADDABLE.map((a) => (
                    <li key={a.type}>
                      <button
                        type="button"
                        draggable={!disabled}
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", `new:${a.type}`);
                          e.dataTransfer.effectAllowed = "copy";
                          setDrag(`new:${a.type}`);
                        }}
                        onDragEnd={() => setDrag(null)}
                        onClick={() => place(`new:${a.type}`, "new")}
                        aria-label={`افزودن «${a.label}» در ردیفی تازه`}
                        className="flex h-full w-full cursor-grab flex-col items-start gap-2 rounded-xl border border-border bg-background p-2.5 text-start transition-colors hover:border-primary/50 hover:bg-primary/5 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                          <a.icon className="size-4" />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="text-sm font-semibold">{a.label}</span>
                          <span className="text-[0.7rem] leading-5 text-muted-foreground">{a.hint}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>
        </div>

        {/* floating save bar: always within reach while arranging a long page (also Ctrl/⌘+S) */}
        <div className="pointer-events-none sticky bottom-5 z-40 flex justify-center">
          <div role="region" aria-label="ذخیره صفحه" className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-card/90 p-1.5 shadow-[0_24px_60px_-24px_rgb(15_23_42/0.6)] ring-1 ring-border/80 backdrop-blur-xl">
            <span
              aria-live="polite"
              className={`inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-xs font-bold whitespace-nowrap transition-colors ${dirty ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"}`}
            >
              {dirty ? (
                <span aria-hidden className="relative flex size-2">
                  <span className="absolute inset-0 rounded-full bg-amber-500 motion-safe:animate-ping" />
                  <span className="relative size-2 rounded-full bg-amber-500" />
                </span>
              ) : (
                <Check aria-hidden className="size-3.5" strokeWidth={3} />
              )}
              {dirty ? "تغییرات ذخیره نشده" : "ذخیره شده"}
            </span>
            <span aria-hidden className="mx-0.5 h-6 w-px bg-border" />
            <button
              type="button"
              onClick={() => setPreview("desktop")}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            >
              <MonitorPlay aria-hidden className="size-3.5" />
              پیش‌نمایش
            </button>
            <button
              type="button"
              onClick={reset}
              title="بازگشت به چیدمان پیش‌فرض"
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            >
              <RotateCcw aria-hidden className="size-3.5" />
              پیش‌فرض
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={!dirty || saving}
              title="ذخیره (Ctrl+S)"
              data-guide="event-page-save"
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-gradient-to-l from-primary to-[#5b4bdb] px-5 text-sm font-bold text-white shadow-[0_10px_24px_-10px] shadow-primary transition hover:-translate-y-0.5 hover:shadow-[0_14px_28px_-10px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:translate-y-0 disabled:from-muted-foreground/40 disabled:to-muted-foreground/40 disabled:shadow-none motion-reduce:transform-none"
            >
              {saving ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Save aria-hidden className="size-4" />}
              {saving ? "در حال ذخیره…" : "ذخیره صفحه"}
            </button>
          </div>
        </div>
      </fieldset>

      {preview && (
        // full-screen preview of the draft, without the editor's outlines; real viewport widths per device
        <div role="dialog" aria-modal="true" aria-label="پیش‌نمایش صفحه همایش" className="fixed inset-0 z-[60] flex flex-col bg-[#0b1020]/80 backdrop-blur-sm">
          <div className="flex items-center gap-3 px-4 py-3 text-white">
            <span className="text-sm font-bold">پیش‌نمایش صفحه</span>
            <span className="text-xs text-white/60">{dirty ? "شامل تغییرات ذخیره‌نشده" : "همان چیزی که در سایت دیده می‌شود"}</span>
            <div role="radiogroup" aria-label="اندازه‌ی صفحه" className="mx-auto flex gap-1 rounded-full bg-white/10 p-1 ring-1 ring-white/15">
              {(
                [
                  ["desktop", "دسکتاپ", Monitor],
                  ["tablet", "تبلت", Tablet],
                  ["mobile", "موبایل", Smartphone],
                ] as const
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={preview === key}
                  onClick={() => setPreview(key)}
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${preview === key ? "bg-white text-[#0b1f52]" : "text-white/75 hover:text-white"}`}
                >
                  <Icon aria-hidden className="size-3.5" />
                  {label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setPreview(null)} aria-label="بستن پیش‌نمایش" className="grid size-9 cursor-pointer place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/20">
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 justify-center px-4 pb-4">
            <iframe
              ref={frame}
              title="پیش‌نمایش صفحه همایش"
              src={`/preview/event?slug=${encodeURIComponent(slug)}&id=${encodeURIComponent(eventId)}`}
              className={`h-full rounded-2xl bg-background shadow-2xl ring-1 ring-white/10 transition-[width] duration-300 ${preview === "desktop" ? "w-full" : preview === "tablet" ? "w-[820px] max-w-full" : "w-[390px] max-w-full"}`}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function Editor(props: { s: EventPageSection; slug: string; eventId: string; dates: EventDates; files: FileMeta; onChange: (p: Partial<EventPageSection>) => void }) {
  const { s, slug, eventId, onChange } = props;
  if (s.type === "header") return <HeroEditor s={s} slug={slug} eventId={eventId} onChange={onChange} />;
  return (
    <>
      <Content {...props} />
      <LookEditor s={s} onChange={onChange} />
    </>
  );
}

const BUILTIN_TITLE: Partial<Record<EventPageSection["type"], string>> = { description: "درباره رویداد", details: "", registration: "", cover: "" };

/** heading, eyebrow, intro, alignment and frame of any section */
function LookEditor({ s, onChange }: { s: EventPageSection; onChange: (p: Partial<EventPageSection>) => void }) {
  return (
    <fieldset className="grid gap-4 border-t border-border px-3 py-3 sm:grid-cols-2">
      <legend className="sr-only">ظاهر و متن بخش</legend>
      <p className="text-sm font-semibold sm:col-span-2">ظاهر و متن بخش</p>
      {isBuiltin(s) && s.type !== "header" && (
        <Field label="عنوان بخش" hint={BUILTIN_TITLE[s.type] ? `خالی یعنی «${BUILTIN_TITLE[s.type]}».` : "خالی یعنی بدون عنوان."}>
          {(p) => <Input {...p} value={"title" in s ? (s.title ?? "") : ""} maxLength={120} onChange={(e) => onChange({ title: e.target.value } as Partial<EventPageSection>)} />}
        </Field>
      )}
      <Field label="روتیتر" hint="خط کوتاه بالای عنوان؛ خالی یعنی روتیتر پیش‌فرض همین بخش (مثل «اخبار همایش»).">
        {(p) => <Input {...p} value={s.eyebrow ?? ""} maxLength={80} onChange={(e) => onChange({ eyebrow: e.target.value })} />}
      </Field>
      <Field label="توضیح کوتاه زیر عنوان" className="sm:col-span-2">
        {(p) => <Textarea {...p} value={s.intro ?? ""} maxLength={500} className="min-h-20" onChange={(e) => onChange({ intro: e.target.value })} />}
      </Field>
      <Field label="چینش عنوان">
        {(p) => (
          <Select {...p} value={s.align ?? "start"} onChange={(e) => onChange({ align: e.target.value as SectionAlign })}>
            <option value="start">راست‌چین</option>
            <option value="center">وسط‌چین</option>
          </Select>
        )}
      </Field>
      <Field label="قاب">
        {(p) => (
          <Select {...p} value={s.variant ?? "card"} onChange={(e) => onChange({ variant: e.target.value as SectionVariant })}>
            <option value="card">کارت (با قاب و سایه)</option>
            <option value="plain">ساده (بدون قاب، روی زمینه‌ی ردیف)</option>
          </Select>
        )}
      </Field>
    </fieldset>
  );
}

/** the page hero: its words, buttons, countdown and picture */
function HeroEditor({ s, slug, eventId, onChange }: { s: BuiltinPageSection; slug: string; eventId: string; onChange: (p: Partial<EventPageSection>) => void }) {
  const toast = useToast();
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const saved = s.fileId ? `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${s.fileId}` : null;
  return (
    <div className="grid gap-4 border-t border-border px-3 py-3 sm:grid-cols-2">
      <Field label="عنوان بزرگ" hint="خالی یعنی عنوان رویداد." className="sm:col-span-2">
        {(p) => <Input {...p} value={s.title ?? ""} maxLength={200} onChange={(e) => onChange({ title: e.target.value })} />}
      </Field>
      <Field label="خط بالای عنوان" hint="مثل «دهمین همایش ملی» یا شعار همایش." className="sm:col-span-2">
        {(p) => <Input {...p} value={s.subtitle ?? ""} maxLength={300} onChange={(e) => onChange({ subtitle: e.target.value })} />}
      </Field>
      <Field label="متن دکمه‌ی ثبت‌نام" hint="خالی یعنی «ثبت‌نام در رویداد».">
        {(p) => <Input {...p} value={s.primaryLabel ?? ""} maxLength={40} onChange={(e) => onChange({ primaryLabel: e.target.value })} />}
      </Field>
      <Field label="متن دکمه‌ی مقاله" hint="وقتی فراخوان باز است؛ خالی یعنی «ارسال مقاله».">
        {(p) => <Input {...p} value={s.secondaryLabel ?? ""} maxLength={40} onChange={(e) => onChange({ secondaryLabel: e.target.value })} />}
      </Field>
      <label className="flex cursor-pointer items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" className="size-4 accent-primary" checked={s.countdown !== false} onChange={(e) => onChange({ countdown: e.target.checked })} />
        شمارش معکوس تا آغاز رویداد نمایش داده شود
      </label>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <span className="text-sm font-medium">تصویر سربرگ</span>
        {(preview || saved) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview ?? saved!} alt="پیش‌نمایش تصویر سربرگ" className="max-h-40 w-fit rounded-xl object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />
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
        <p className="text-xs text-muted-foreground">بدون تصویر، تصویر رویداد نمایش داده می‌شود. پیشنهاد: تصویر ۴:۳، دست‌کم ۱۲۰۰ پیکسل عرض.</p>
      </div>
    </div>
  );
}

function Content({ s, slug, eventId, dates, files, onChange }: { s: EventPageSection; slug: string; eventId: string; dates: EventDates; files: FileMeta; onChange: (p: Partial<EventPageSection>) => void }) {
  if (s.type === "banner") return <BannerEditor s={s} slug={slug} eventId={eventId} onChange={onChange} />;
  if (s.type === "dates") return <DatesEditor s={s} dates={dates} onChange={onChange} />;
  if (s.type === "people") return <PeopleEditor s={s} slug={slug} eventId={eventId} onChange={onChange} />;
  if (s.type === "text") return <TextEditor s={s} onChange={onChange} />;
  if (s.type === "announcements") return <AnnouncementsEditor s={s} slug={slug} eventId={eventId} onChange={onChange} />;
  if (s.type === "downloads") return <DownloadsEditor s={s} slug={slug} files={files} onChange={onChange} />;
  if (s.type === "sponsors") return <SponsorsEditor s={s} slug={slug} eventId={eventId} onChange={onChange} />;
  if (s.type === "slider") return <SliderEditor s={s} slug={slug} eventId={eventId} onChange={onChange} />;
  if (s.type === "stats") return <StatsEditor s={s} onChange={onChange} />;
  if (s.type === "links") return <LinksEditor s={s} onChange={onChange} />;
  if (s.type === "cta") return <CtaEditor s={s} onChange={onChange} />;
  return null;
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
          <Select {...p} value={s.size ?? "tall"} onChange={(e) => onChange({ size: e.target.value as "short" | "tall" | "auto" })}>
            <option value="tall">نوار بلند</option>
            <option value="short">نوار کوتاه (سربرگ)</option>
            <option value="auto">کامل با نسبت خود تصویر (پوستر، بنر کناری)</option>
          </Select>
        )}
      </Field>
      <Field label="پیوند" hint="اختیاری؛ با زدن روی بنر باز می‌شود." className="sm:col-span-2">
        {(p) => <Input {...p} dir="ltr" type="url" placeholder="https://" value={s.link ?? ""} maxLength={500} onChange={(e) => onChange({ link: e.target.value || undefined })} />}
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
      <Field label="نمایش">
        {(p) => (
          <Select {...p} value={s.style ?? "cards"} onChange={(e) => onChange({ style: e.target.value as "cards" | "compact" })}>
            <option value="cards">کارت با عکس بزرگ (سخنرانان)</option>
            <option value="compact">عکس‌های کوچک گرد در یک ردیف (کمیته، دبیران)</option>
          </Select>
        )}
      </Field>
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

type Slide = SliderPageSection["items"][number];

/** Slides of a picture slider: upload, caption, link, and how it runs. */
function SliderEditor({ s, slug, eventId, onChange }: { s: SliderPageSection; slug: string; eventId: string; onChange: (p: Partial<SliderPageSection>) => void }) {
  const toast = useToast();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<number | "new" | null>(null);
  const items = s.items;
  const setItems = (next: Slide[]) => onChange({ items: next });
  const setItem = (i: number, p: Partial<Slide>) => setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const swap = (i: number, j: number) => {
    const next = [...items];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setItems(next);
  };
  const upload = (f: File, at: number | "new") => {
    setBusy(at);
    void uploadFile(slug, f, "news_image")
      .then(
        (m) => {
          setPreviews((x) => ({ ...x, [m.id]: URL.createObjectURL(f) }));
          if (at === "new") setItems([...items, { fileId: m.id }]);
          else setItem(at, { fileId: m.id });
        },
        (err) => toast(errorMessage(err)),
      )
      .finally(() => setBusy(null));
  };
  const src = (id: string) => previews[id] ?? `/api/proxy/v1/tenants/${slug}/events/${eventId}/files/${id}`;
  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 py-3">
      <Field label="عنوان بخش" hint="خالی یعنی اسلایدر بدون عنوان نمایش داده می‌شود.">
        {(p) => <Input {...p} value={s.title ?? ""} maxLength={120} placeholder="مثلاً: گالری تصاویر" onChange={(e) => onChange({ title: e.target.value })} />}
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="نمایش تصویر">
          {(p) => (
            <Select {...p} value={s.fit ?? "cover"} onChange={(e) => onChange({ fit: e.target.value as "cover" | "auto" })}>
              <option value="cover">هم‌اندازه (برش‌خورده در یک قاب)</option>
              <option value="auto">کامل (هر تصویر با نسبت خودش)</option>
            </Select>
          )}
        </Field>
        <Field label="نسبت قاب" hint="فقط در حالت هم‌اندازه">
          {(p) => (
            <Select {...p} value={s.ratio ?? "16-9"} disabled={(s.fit ?? "cover") !== "cover"} onChange={(e) => onChange({ ratio: e.target.value as SliderPageSection["ratio"] })}>
              <option value="21-9">عریض (۲۱:۹)</option>
              <option value="16-9">استاندارد (۱۶:۹)</option>
              <option value="4-3">بلند (۴:۳)</option>
            </Select>
          )}
        </Field>
        <Field label="گردش خودکار" hint="«بدون گردش» یعنی فقط با دکمه‌ها جابه‌جا می‌شود.">
          {(p) => (
            <Select {...p} value={String(s.autoplay ?? 0)} onChange={(e) => onChange({ autoplay: Number(e.target.value) || undefined })}>
              <option value="0">بدون گردش خودکار</option>
              <option value="4">هر ۴ ثانیه</option>
              <option value="6">هر ۶ ثانیه</option>
              <option value="10">هر ۱۰ ثانیه</option>
            </Select>
          )}
        </Field>
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">هنوز تصویری اضافه نشده است؛ دست‌کم دو تصویر اسلایدر را معنادار می‌کند.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map((it, i) => {
            const n = (i + 1).toLocaleString("fa-IR");
            return (
              <li key={i} className="flex flex-wrap items-start gap-3 rounded-xl border border-border p-3">
                <div className="flex flex-col items-center gap-1.5">
                  <span className="grid h-16 w-24 place-items-center overflow-hidden rounded-lg border border-border bg-muted text-muted-foreground">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src(it.fileId)} alt="" className="size-full object-cover" />
                  </span>
                  <label className="cursor-pointer text-xs text-primary underline">
                    {busy === i ? "در حال بارگذاری…" : "تعویض تصویر"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      aria-label={`تصویر اسلاید ${n}`}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) upload(f, i);
                      }}
                    />
                  </label>
                </div>
                <div className="grid min-w-0 flex-1 gap-2">
                  <Input aria-label={`عنوان اسلاید ${n}`} placeholder="عنوان روی تصویر (اختیاری)" value={it.caption ?? ""} maxLength={160} onChange={(e) => setItem(i, { caption: e.target.value || undefined })} />
                  <Input aria-label={`توضیح اسلاید ${n}`} placeholder="یک خط توضیح (اختیاری)" value={it.body ?? ""} maxLength={500} onChange={(e) => setItem(i, { body: e.target.value || undefined })} />
                  <Input aria-label={`پیوند اسلاید ${n}`} dir="ltr" type="url" placeholder="https://… (اختیاری)" value={it.link ?? ""} maxLength={500} onChange={(e) => setItem(i, { link: e.target.value || undefined })} />
                </div>
                <div className="flex items-center gap-1">
                  <IconButton label={`بالاتر بردن اسلاید ${n}`} disabled={i === 0} onClick={() => swap(i, i - 1)}>
                    <ArrowUp aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`پایین‌تر بردن اسلاید ${n}`} disabled={i === items.length - 1} onClick={() => swap(i, i + 1)}>
                    <ArrowDown aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`حذف اسلاید ${n}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden className="size-4 text-danger" />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <label className={`inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm font-semibold hover:bg-muted/70 ${items.length >= 20 ? "pointer-events-none opacity-40" : ""}`}>
        <Plus aria-hidden className="size-4" />
        {busy === "new" ? "در حال بارگذاری…" : "افزودن تصویر"}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) upload(f, "new");
            e.target.value = "";
          }}
        />
      </label>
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
      <Field label="نمایش">
        {(p) => (
          <Select {...p} value={s.style ?? "featured"} onChange={(e) => onChange({ style: e.target.value as "featured" | "feed" })}>
            <option value="featured">اولی برجسته، بقیه فهرست</option>
            <option value="feed">خبرنامه: هر اطلاعیه با پوستر کامل</option>
          </Select>
        )}
      </Field>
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

function StatsEditor({ s, onChange }: { s: StatsPageSection; onChange: (p: Partial<StatsPageSection>) => void }) {
  const setItem = (i: number, p: Partial<StatsPageSection["items"][number]>) => onChange({ items: s.items.map((it, j) => (j === i ? { ...it, ...p } : it)) });
  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 py-3">
      <Field label="عنوان بخش" hint="اختیاری؛ مثلاً «همایش در یک نگاه».">
        {(p) => <Input {...p} value={s.title ?? ""} maxLength={120} onChange={(e) => onChange({ title: e.target.value })} />}
      </Field>
      <ol className="flex flex-col gap-2">
        {s.items.map((it, i) => {
          const n = fa(i + 1);
          return (
            <li key={i} className="grid items-end gap-2 rounded-xl border border-border p-2 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)_auto]">
              <Input aria-label={`عدد ${n}`} placeholder="۱۲۰+" value={it.value} maxLength={20} onChange={(e) => setItem(i, { value: e.target.value })} />
              <Input aria-label={`عنوان عدد ${n}`} placeholder="مقاله‌ی پذیرفته‌شده" value={it.label} maxLength={80} onChange={(e) => setItem(i, { label: e.target.value })} />
              <Input aria-label={`توضیح عدد ${n}`} placeholder="توضیح (اختیاری)" value={it.note ?? ""} maxLength={120} onChange={(e) => setItem(i, { note: e.target.value || undefined })} />
              <IconButton label={`حذف عدد ${n}`} onClick={() => onChange({ items: s.items.filter((_, j) => j !== i) })}>
                <Trash2 aria-hidden className="size-4 text-danger" />
              </IconButton>
            </li>
          );
        })}
      </ol>
      <Button size="sm" variant="secondary" className="self-start" disabled={s.items.length >= 8} onClick={() => onChange({ items: [...s.items, { value: "", label: "" }] })}>
        <Plus aria-hidden className="size-4" />
        عدد تازه {s.items.length >= 8 && "(حداکثر ۸)"}
      </Button>
    </div>
  );
}

function CtaEditor({ s, onChange }: { s: CtaPageSection; onChange: (p: Partial<CtaPageSection>) => void }) {
  return (
    <div className="grid gap-4 border-t border-border px-3 py-3 sm:grid-cols-2">
      <Field label="عنوان" required className="sm:col-span-2">
        {(p) => <Input {...p} value={s.title} maxLength={160} placeholder="جای خود را در همایش رزرو کنید" onChange={(e) => onChange({ title: e.target.value })} />}
      </Field>
      <Field label="متن کوتاه" className="sm:col-span-2">
        {(p) => <Textarea {...p} value={s.body ?? ""} maxLength={500} className="min-h-20" onChange={(e) => onChange({ body: e.target.value || undefined })} />}
      </Field>
      <Field label="دکمه به کجا برود" hint="دکمه‌ی ثبت‌نام و مقاله فقط وقتی دیده می‌شود که ثبت‌نام یا فراخوان باز باشد.">
        {(p) => (
          <Select {...p} value={s.target} onChange={(e) => onChange({ target: e.target.value as CtaPageSection["target"] })}>
            <option value="register">ثبت‌نام در رویداد</option>
            <option value="call">ارسال مقاله</option>
            <option value="link">یک نشانی اینترنتی</option>
          </Select>
        )}
      </Field>
      <Field label="متن دکمه" hint="خالی یعنی متن پیش‌فرض («ثبت‌نام»، «ارسال مقاله»…).">
        {(p) => <Input {...p} value={s.buttonLabel ?? ""} maxLength={40} onChange={(e) => onChange({ buttonLabel: e.target.value || undefined })} />}
      </Field>
      {s.target === "link" && (
        <Field label="نشانی" required className="sm:col-span-2">
          {(p) => <Input {...p} dir="ltr" type="url" placeholder="https://" value={s.link ?? ""} maxLength={500} onChange={(e) => onChange({ link: e.target.value || undefined })} />}
        </Field>
      )}
    </div>
  );
}

function LinksEditor({ s, onChange }: { s: LinksPageSection; onChange: (p: Partial<LinksPageSection>) => void }) {
  const setItem = (i: number, p: Partial<LinksPageSection["items"][number]>) => onChange({ items: s.items.map((it, j) => (j === i ? { ...it, ...p } : it)) });
  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 py-3">
      <Field label="عنوان بخش" hint="اختیاری؛ مثلاً «دسترسی سریع».">
        {(p) => <Input {...p} value={s.title ?? ""} maxLength={120} onChange={(e) => onChange({ title: e.target.value })} />}
      </Field>
      <ol className="flex flex-col gap-2">
        {s.items.map((it, i) => {
          const n = fa(i + 1);
          return (
            <li key={i} className="grid items-end gap-2 rounded-xl border border-border p-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <Input aria-label={`عنوان پیوند ${n}`} placeholder="راهنمای نویسندگان" value={it.label} maxLength={120} onChange={(e) => setItem(i, { label: e.target.value })} />
              <Input aria-label={`نشانی پیوند ${n}`} dir="ltr" type="url" placeholder="https://" value={it.url} maxLength={500} onChange={(e) => setItem(i, { url: e.target.value })} />
              <IconButton label={`حذف پیوند ${n}`} onClick={() => onChange({ items: s.items.filter((_, j) => j !== i) })}>
                <Trash2 aria-hidden className="size-4 text-danger" />
              </IconButton>
            </li>
          );
        })}
      </ol>
      <Button size="sm" variant="secondary" className="self-start" disabled={s.items.length >= 20} onClick={() => onChange({ items: [...s.items, { label: "", url: "" }] })}>
        <Plus aria-hidden className="size-4" />
        پیوند تازه
      </Button>
    </div>
  );
}
