import { z } from 'zod';
import type { EventPage, EventPageSection, PageArea, PageRow, RowLayout } from '../../database/schema.js';
import { cleanHtml } from './html.js';

/**
 * A conference page built by its organiser: sections placed in three areas (full-width top, main
 * column, side column) in the order given. The event's own blocks (title, cover, details,
 * description, registration box) are sections too — they can move and hide but never disappear, so
 * a page is always complete; an event without a page gets today's layout.
 */
export const PAGE_AREAS = ['top', 'main', 'side'] as const;
export const BUILTIN_SECTIONS = ['header', 'cover', 'details', 'description', 'registration'] as const;
type Builtin = (typeof BUILTIN_SECTIONS)[number];

// `area` is the first layout (three areas); rows replaced it and old pages are converted on read
const common = {
  id: z.string().min(1).max(40),
  area: z.enum(PAGE_AREAS).optional(),
  hidden: z.boolean().optional(),
  eyebrow: z.string().max(80).optional(),
  intro: z.string().max(500).optional(),
  align: z.enum(['start', 'center']).optional(),
  variant: z.enum(['card', 'plain']).optional(),
};
const label = z.string().trim().min(1).max(40).optional();
const sectionSchema = z.union([
  z
    .object({
      ...common,
      type: z.literal('header'),
      title: z.string().max(200).optional(),
      subtitle: z.string().max(300).optional(),
      primaryLabel: label,
      secondaryLabel: label,
      countdown: z.boolean().optional(),
      fileId: z.string().uuid().nullable().optional(),
    })
    .strict(),
  z.object({ ...common, type: z.enum(['cover', 'details', 'description', 'registration']), title: z.string().max(120).optional() }).strict(),
  z
    .object({
      ...common,
      type: z.literal('banner'),
      fileId: z.string().uuid().nullable(),
      subtitle: z.string().max(300).optional(),
      size: z.enum(['short', 'tall', 'auto']).optional(),
      link: z.string().url().max(500).optional(),
    })
    .strict(),
  z
    .object({
      ...common,
      type: z.literal('dates'),
      title: z.string().max(120).optional(),
      rows: z
        .array(z.object({ label: z.string().trim().min(1).max(120), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().max(120).optional() }).strict())
        .max(20),
    })
    .strict(),
  z
    .object({
      ...common,
      type: z.literal('people'),
      title: z.string().max(120).optional(),
      items: z
        .array(
          z
            .object({
              name: z.string().trim().min(1).max(120),
              role: z.string().max(160).optional(),
              fileId: z.string().uuid().nullable(),
              link: z.string().url().max(500).optional(),
            })
            .strict(),
        )
        .max(30),
      style: z.enum(['cards', 'compact']).optional(),
    })
    .strict(),
  z
    .object({
      ...common,
      type: z.literal('sponsors'),
      title: z.string().max(120).optional(),
      items: z
        .array(
          z
            .object({
              name: z.string().trim().min(1).max(120),
              fileId: z.string().uuid().nullable(),
              link: z.string().url().max(500).optional(),
            })
            .strict(),
        )
        .max(40),
    })
    .strict(),
  z
    .object({
      ...common,
      type: z.literal('downloads'),
      title: z.string().max(120).optional(),
      items: z
        .array(z.object({ name: z.string().trim().min(1).max(160), fileId: z.string().uuid(), note: z.string().max(160).optional() }).strict())
        .max(20),
    })
    .strict(),
  z
    .object({
      ...common,
      type: z.literal('announcements'),
      title: z.string().max(120).optional(),
      items: z
        .array(
          z
            .object({
              title: z.string().trim().min(1).max(200),
              date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
              body: z.string().max(2000).optional(),
              fileId: z.string().uuid().nullable(),
            })
            .strict(),
        )
        .max(30),
      style: z.enum(['featured', 'feed']).optional(),
    })
    .strict(),
  z
    .object({
      ...common,
      type: z.literal('slider'),
      title: z.string().max(120).optional(),
      items: z
        .array(
          z
            .object({
              fileId: z.string().uuid(),
              caption: z.string().max(160).optional(),
              body: z.string().max(500).optional(),
              link: z.string().url().max(500).optional(),
            })
            .strict(),
        )
        .max(20),
      fit: z.enum(['cover', 'auto']).optional(),
      ratio: z.enum(['21-9', '16-9', '4-3']).optional(),
      autoplay: z.number().int().min(0).max(30).optional(),
    })
    .strict(),
  z
    .object({
      ...common,
      type: z.literal('links'),
      title: z.string().max(120).optional(),
      items: z.array(z.object({ label: z.string().trim().min(1).max(120), url: z.string().url().max(500) }).strict()).max(20),
    })
    .strict(),
  z.object({ ...common, type: z.literal('text'), title: z.string().max(120).optional(), html: z.string().max(50_000) }).strict(),
  z
    .object({
      ...common,
      type: z.literal('stats'),
      title: z.string().max(120).optional(),
      items: z
        .array(z.object({ value: z.string().trim().min(1).max(20), label: z.string().trim().min(1).max(80), note: z.string().max(120).optional() }).strict())
        .max(8),
    })
    .strict(),
  z
    .object({
      ...common,
      type: z.literal('cta'),
      title: z.string().trim().min(1).max(160),
      body: z.string().max(500).optional(),
      buttonLabel: z.string().max(40).optional(),
      target: z.enum(['register', 'call', 'link']),
      link: z.string().url().max(500).optional(),
    })
    .strict()
    .refine((s) => s.target !== 'link' || !!s.link, { message: 'a link button needs its web address', path: ['link'] }),
]);
export const ROW_LAYOUTS = ['1', '1-1', '2-1', '1-2', '1-1-1', '1-2-1'] as const;
export const ROW_BACKGROUNDS = ['none', 'soft', 'brand'] as const;
const COLUMNS: Record<RowLayout, number> = { '1': 1, '1-1': 2, '2-1': 2, '1-2': 2, '1-1-1': 3, '1-2-1': 3 };
const rowSchema = z
  .object({
    id: z.string().min(1).max(40),
    layout: z.enum(ROW_LAYOUTS),
    background: z.enum(ROW_BACKGROUNDS).optional(),
    width: z.enum(['contained', 'full']).optional(),
    columns: z.array(z.array(z.string().min(1).max(40)).max(40)).max(3),
  })
  .strict();
export const pageSchema = z.object({ sections: z.array(sectionSchema).max(40), rows: z.array(rowSchema).max(30).optional() }).strict();

/** Where each built-in block sits when the organiser has not placed it (today's event page). */
const DEFAULT_PLACE: Record<Builtin, PageArea> = { cover: 'main', header: 'main', details: 'main', description: 'main', registration: 'side' };
const DEFAULT_ORDER: Builtin[] = ['cover', 'header', 'details', 'description', 'registration'];
const isBuiltin = (t: string): t is Builtin => (BUILTIN_SECTIONS as readonly string[]).includes(t);

/** Every built-in block exactly once (missing ones in their default place), section ids unique. */
export function normalizePage(page: EventPage | null | undefined): EventPage {
  const ids = new Set<string>();
  const builtins = new Set<string>();
  const sections: EventPageSection[] = [];
  for (const s of page?.sections ?? []) {
    if (ids.has(s.id) || (isBuiltin(s.type) && builtins.has(s.type))) continue;
    ids.add(s.id);
    if (isBuiltin(s.type)) builtins.add(s.type);
    sections.push(s);
  }
  for (const b of DEFAULT_ORDER) if (!builtins.has(b)) sections.push({ id: b, type: b, area: DEFAULT_PLACE[b] });
  return { sections, rows: normalizeRows(sections, page?.rows) };
}

/**
 * The page's rows: every section placed exactly once, each row with as many columns as its layout,
 * the header (the page hero) alone in its own row. A page saved before rows existed is converted
 * from its areas: the hero, then the top area, then main and side as a two-thirds/one-third row.
 */
function normalizeRows(sections: EventPageSection[], rows: PageRow[] | undefined): PageRow[] {
  const known = new Set(sections.map((s) => s.id));
  const headerId = sections.find((s) => s.type === 'header')?.id;
  let source = rows;
  if (!source) {
    const of = (a: PageArea) => sections.filter((s) => (s.area ?? 'main') === a && s.id !== headerId).map((s) => s.id);
    const side = of('side');
    source = [
      ...(headerId ? [{ id: 'r-hero', layout: '1' as const, columns: [[headerId]] }] : []),
      ...(of('top').length ? [{ id: 'r-top', layout: '1' as const, columns: [of('top')] }] : []),
      side.length ? { id: 'r-main', layout: '2-1' as const, columns: [of('main'), side] } : { id: 'r-main', layout: '1' as const, columns: [of('main')] },
    ];
  }
  const placed = new Set<string>();
  const rowIds = new Set<string>();
  const out: PageRow[] = [];
  for (const r of source) {
    if (rowIds.has(r.id)) continue;
    rowIds.add(r.id);
    const n = COLUMNS[r.layout];
    const cols: string[][] = Array.from({ length: n }, () => []);
    r.columns.forEach((col, i) => {
      for (const id of col) {
        if (!known.has(id) || placed.has(id)) continue;
        placed.add(id);
        cols[Math.min(i, n - 1)]!.push(id);
      }
    });
    // the hero spans the page: lift it out into its own row just before
    const at = cols.findIndex((c) => headerId && c.includes(headerId));
    if (headerId && at >= 0 && (n > 1 || cols[at]!.length > 1)) {
      cols[at] = cols[at]!.filter((id) => id !== headerId);
      out.push({ id: `${r.id}-hero`, layout: '1', columns: [[headerId]] });
    }
    out.push({ ...r, columns: cols });
  }
  const left = sections.filter((s) => !placed.has(s.id)).map((s) => s.id);
  if (left.length) out.push({ id: 'r-rest', layout: '1', columns: [left] });
  return out;
}

/** Free-text sections keep only the safe formatting the news editor allows. */
export function cleanPage(page: EventPage): EventPage {
  return { ...page, sections: page.sections.map((s) => (s.type === 'text' ? { ...s, html: cleanHtml(s.html) } : s)) };
}

/** Images and files the page shows; only these (and the cover) are served publicly. */
export function pageFileIds(page: EventPage | null | undefined): string[] {
  return (page?.sections ?? []).flatMap((s) => {
    if (s.type === 'banner' || s.type === 'header') return s.fileId ? [s.fileId] : [];
    if (s.type === 'people' || s.type === 'sponsors' || s.type === 'announcements') return s.items.flatMap((p) => (p.fileId ? [p.fileId] : []));
    if (s.type === 'slider') return s.items.map((p) => p.fileId);
    if (s.type === 'downloads') return s.items.map((d) => d.fileId);
    return [];
  });
}
