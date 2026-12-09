import { z } from 'zod';

// Trimmed text without markup or control characters.
export const text = (max = 120, min = 1) =>
  z.string().trim().min(min).max(max).regex(/^[^<>\u0000-\u0008\u000B-\u001F\u007F]*$/, 'Contains characters that are not allowed');
export const id = text(60);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const phone = z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number');
export const gstin = z.string().trim().toUpperCase().regex(/^[0-9A-Z]{15}$/, 'GSTIN has 15 letters or digits');
export const date = z.iso.date('Use a real date in YYYY-MM-DD format');
export const money = z.number().positive().max(10_000_000).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'At most 2 decimal places');
export const quantity = z.number().int().positive().max(1_000_000);
export const password = z.string().min(8)
  .refine((v) => Buffer.byteLength(v) <= 72, 'At most 72 bytes')
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Include at least one letter and one number');
export const queryBoolean = z.enum(['true', 'false']).transform((v) => v === 'true');

export const atLeastOne = (schema) => schema.refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');
export const idParam = z.strictObject({ id });

/** Strict query schema with pagination, search and an allow-list of sort fields. */
export const listQuery = (sortFields = [], extra = {}) =>
  z.strictObject({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    ...(sortFields.length ? { sortBy: z.enum(sortFields).optional() } : {}),
    order: z.enum(['asc', 'desc']).optional(),
    q: text(100, 0).optional(),
    ...extra,
  });
