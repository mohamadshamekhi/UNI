import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import type { PaperFileFormat, PaperFileRules } from '../../database/schema.js';

/** The files a paper of a track is sent with (phase 6: «فایل مقاله به تفکیک محور»). */

const MIMES: Record<PaperFileFormat, string[]> = {
  pdf: ['application/pdf'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  image: ['image/png', 'image/jpeg'],
};

export const DEFAULT_FILE_RULES: PaperFileRules = { formats: ['pdf', 'docx'], maxMb: null, extras: [] };

export const fileRulesSchema = z
  .object({
    formats: z.array(z.enum(['pdf', 'docx'])).min(1).max(2),
    maxMb: z.number().int().min(1).max(30).nullable().default(null),
    extras: z
      .array(
        z.object({
          key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
          label: z.string().trim().min(2).max(120),
          hint: z.string().trim().max(300).nullish(),
          formats: z.array(z.enum(['pdf', 'docx', 'xlsx', 'image'])).min(1).max(4),
          required: z.boolean().default(false),
        }),
      )
      .max(10)
      .default([]),
  })
  .refine((r) => new Set(r.extras.map((x) => x.key)).size === r.extras.length, { path: ['extras'], message: 'duplicate key' });

export function parseFileRules(input: unknown): PaperFileRules {
  const r = fileRulesSchema.safeParse(input);
  if (!r.success) throw new AppError('VALIDATION_FAILED', { field: `fileRules.${r.error.issues[0]?.path.join('.') ?? ''}` });
  return r.data;
}

const allowed = (formats: PaperFileFormat[]) => formats.flatMap((f) => MIMES[f]);

type FileLike = { id: string; purpose: string; mimeType: string; sizeBytes: number };

/** The manuscript must be in one of the track's formats and within its size. */
export function checkManuscript(rules: PaperFileRules, f: FileLike, field = 'manuscriptFileId') {
  if (f.purpose !== 'paper_manuscript') throw new AppError('VALIDATION_FAILED', { field });
  if (!allowed(rules.formats).includes(f.mimeType)) throw new AppError('FILE_TYPE_NOT_ALLOWED', { field, formats: rules.formats });
  if (rules.maxMb && f.sizeBytes > rules.maxMb * 1024 * 1024) throw new AppError('FILE_TOO_LARGE', { field, maxMb: rules.maxMb });
}

/**
 * Works out the extra files of a version: the ones sent now, and for a revision the earlier
 * version's files where nothing new was sent. Returns the keys whose files must still be linked.
 */
export function resolveExtras(rules: PaperFileRules, sent: Record<string, string> = {}, previous: Record<string, string> = {}) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  for (const [key, id] of Object.entries(sent)) {
    if (!rules.extras.some((x) => x.key === key) || typeof id !== 'string' || !uuid.test(id)) throw new AppError('VALIDATION_FAILED', { field: `extraFiles.${key}` });
  }
  const files: Record<string, string> = {};
  for (const x of rules.extras) {
    const id = sent[x.key] ?? previous[x.key];
    if (id) files[x.key] = id;
    else if (x.required) throw new AppError('VALIDATION_FAILED', { field: `extraFiles.${x.key}`, reason: 'required' });
  }
  return files;
}

/** Each newly sent extra file must be an attachment upload in the formats its rule allows. */
export function checkExtra(rules: PaperFileRules, key: string, f: FileLike) {
  const rule = rules.extras.find((x) => x.key === key)!;
  if (f.purpose !== 'paper_attachment') throw new AppError('VALIDATION_FAILED', { field: `extraFiles.${key}` });
  if (!allowed(rule.formats).includes(f.mimeType)) throw new AppError('FILE_TYPE_NOT_ALLOWED', { field: `extraFiles.${key}`, formats: rule.formats });
}
