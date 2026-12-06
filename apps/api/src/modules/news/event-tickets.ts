// EVT-10 — registration groups, discount codes and the days of a conference: the shapes the
// organiser sends, and the arithmetic of a basket. No database here, so it stays testable.
import { z } from 'zod';
import type { DiscountKind } from '../../database/schema.js';

const rule = z
  .object({
    members: z.boolean().optional(),
    authenticated: z.boolean().optional(),
    roles: z.array(z.string().max(60)).max(20).optional(),
    units: z.array(z.object({ id: z.string().uuid(), tree: z.boolean().optional() })).max(20).optional(),
    tenants: z.array(z.string().uuid()).max(50).optional(),
  })
  .strict();

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a day is YYYY-MM-DD');
const money = z.number().int().min(0).max(100_000_000_000);

/** One day of the conference. The organiser sends the whole list; it replaces what was there. */
export const daysSchema = z
  .array(
    z
      .object({
        id: z.string().uuid().optional(),
        day,
        title: z.string().trim().max(120).optional(),
        startsAt: z.string().datetime({ offset: true }).nullish(),
        endsAt: z.string().datetime({ offset: true }).nullish(),
      })
      .strict(),
  )
  .max(30)
  .superRefine((rows, ctx) => {
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      if (seen.has(r.day)) ctx.addIssue({ code: 'custom', path: [i, 'day'], message: 'duplicate day' });
      seen.add(r.day);
      if (r.startsAt && r.endsAt && r.endsAt < r.startsAt) ctx.addIssue({ code: 'custom', path: [i, 'endsAt'], message: 'ends before it starts' });
    });
  });

export const ticketSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    note: z.string().trim().max(300).optional(),
    amount: money.default(0),
    capacity: z.number().int().min(1).max(100_000).nullish(),
    salesFrom: z.string().datetime({ offset: true }).nullish(),
    salesTo: z.string().datetime({ offset: true }).nullish(),
    /** empty object: whoever may register for the event may take this group */
    eligibility: rule.default({}),
    requiresDocs: z.boolean().default(false),
    active: z.boolean().default(true),
    sort: z.number().int().min(0).max(999).default(0),
  })
  .strict()
  .refine((t) => !t.salesFrom || !t.salesTo || t.salesTo > t.salesFrom, { message: 'sales window ends before it starts', path: ['salesTo'] });

export const discountSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(32)
      .regex(/^[A-Za-z0-9_-]+$/, 'letters, digits, - and _ only'),
    kind: z.enum(['percent', 'amount']),
    value: z.number().int().min(1).max(100_000_000_000),
    maxUses: z.number().int().min(1).max(100_000).nullish(),
    perUserLimit: z.number().int().min(1).max(100).default(1),
    validFrom: z.string().datetime({ offset: true }).nullish(),
    validTo: z.string().datetime({ offset: true }).nullish(),
    /** empty: every group */
    ticketIds: z.array(z.string().uuid()).max(50).default([]),
    active: z.boolean().default(true),
  })
  .strict()
  .refine((d) => d.kind !== 'percent' || d.value <= 100, { message: 'a percentage is at most 100', path: ['value'] })
  .refine((d) => !d.validFrom || !d.validTo || d.validTo > d.validFrom, { message: 'the window ends before it starts', path: ['validTo'] });

export type TicketInput = z.infer<typeof ticketSchema>;
export type DiscountInput = z.infer<typeof discountSchema>;

/** Codes are compared without case or stray spaces, and stored as the organiser typed them. */
export const normalizeCode = (code: string) => code.trim().toUpperCase();

/** What a discount takes off a basket, never more than the basket itself. */
export function discountOff(d: { kind: DiscountKind; value: number }, subtotal: number) {
  const off = d.kind === 'percent' ? Math.floor((subtotal * d.value) / 100) : d.value;
  return Math.max(0, Math.min(subtotal, off));
}

/** Is this group on sale right now? (its own window, inside the event's own deadline) */
export const onSale = (t: { active: boolean; salesFrom: Date | null; salesTo: Date | null }, now = new Date()) =>
  t.active && (!t.salesFrom || t.salesFrom <= now) && (!t.salesTo || t.salesTo > now);

// ── EVT-11: workshops, the day's extras, and companions ────────────────────

export const workshopSchema = z
  .object({
    dayId: z.string().uuid().nullish(),
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(1000).optional(),
    presenter: z.string().trim().max(160).optional(),
    startsAt: z.string().datetime({ offset: true }).nullish(),
    endsAt: z.string().datetime({ offset: true }).nullish(),
    room: z.string().trim().max(80).optional(),
    capacity: z.number().int().min(1).max(100_000).nullish(),
    amount: money.default(0),
    certificate: z.boolean().default(false),
    forCompanions: z.boolean().default(false),
    active: z.boolean().default(true),
    sort: z.number().int().min(0).max(999).default(0),
  })
  .strict()
  .refine((w) => !w.startsAt || !w.endsAt || w.endsAt > w.startsAt, { message: 'ends before it starts', path: ['endsAt'] });

export const addonSchema = z
  .object({
    dayId: z.string().uuid().nullish(),
    kind: z.enum(['meal', 'accommodation', 'transfer', 'tour', 'other']),
    title: z.string().trim().min(1).max(160),
    note: z.string().trim().max(300).optional(),
    amount: money.default(0),
    capacity: z.number().int().min(1).max(100_000).nullish(),
    maxQty: z.number().int().min(1).max(20).default(1),
    forCompanions: z.boolean().default(true),
    active: z.boolean().default(true),
    sort: z.number().int().min(0).max(999).default(0),
  })
  .strict();

const pick = z.object({ id: z.string().uuid(), qty: z.number().int().min(1).max(20).default(1) }).strict();

/** What the visitor put in their basket: the group, the extras, and who they bring. */
export const basketSchema = z
  .object({
    ticketId: z.string().uuid().nullish(),
    discountCode: z.string().trim().max(32).nullish(),
    workshopIds: z.array(z.string().uuid()).max(20).default([]),
    addons: z.array(pick).max(30).default([]),
    companions: z
      .array(
        z
          .object({
            fullName: z.string().trim().min(2).max(120),
            nationalId: z
              .string()
              .trim()
              .regex(/^\d{10}$/, 'a national id is ten digits')
              .optional(),
            relation: z.string().trim().max(60).optional(),
            mobile: z
              .string()
              .trim()
              .regex(/^09\d{9}$/, 'a mobile number is 09xxxxxxxxx')
              .optional(),
            workshopIds: z.array(z.string().uuid()).max(20).default([]),
            addons: z.array(pick).max(30).default([]),
          })
          .strict(),
      )
      .max(10)
      .default([]),
  })
  .strict();

export type BasketInput = z.infer<typeof basketSchema>;
