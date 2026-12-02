import { z } from 'zod';
import type { EventPage, EventPageSection, PageArea } from '../../database/schema.js';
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

const common = { id: z.string().min(1).max(40), area: z.enum(PAGE_AREAS), hidden: z.boolean().optional() };
const sectionSchema = z.union([
  z.object({ ...common, type: z.enum(BUILTIN_SECTIONS) }).strict(),
  z
    .object({
      ...common,
      type: z.literal('banner'),
      fileId: z.string().uuid().nullable(),
      subtitle: z.string().max(300).optional(),
      size: z.enum(['short', 'tall']).optional(),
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
    })
    .strict(),
  z.object({ ...common, type: z.literal('text'), title: z.string().max(120).optional(), html: z.string().max(50_000) }).strict(),
]);
export const pageSchema = z.object({ sections: z.array(sectionSchema).max(40) }).strict();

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
  return { sections };
}

/** Free-text sections keep only the safe formatting the news editor allows. */
export function cleanPage(page: EventPage): EventPage {
  return { sections: page.sections.map((s) => (s.type === 'text' ? { ...s, html: cleanHtml(s.html) } : s)) };
}

/** Images and files the page shows; only these (and the cover) are served publicly. */
export function pageFileIds(page: EventPage | null | undefined): string[] {
  return (page?.sections ?? []).flatMap((s) => {
    if (s.type === 'banner') return s.fileId ? [s.fileId] : [];
    if (s.type === 'people' || s.type === 'sponsors' || s.type === 'announcements') return s.items.flatMap((p) => (p.fileId ? [p.fileId] : []));
    if (s.type === 'downloads') return s.items.map((d) => d.fileId);
    return [];
  });
}
