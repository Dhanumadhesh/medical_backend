// All business dates are date-only strings (YYYY-MM-DD) in the pharmacy's timezone.
import { env } from '../config/env.js';

const DAY = 86_400_000;
const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: env.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });

export const dateKey = (value = new Date()) => formatter.format(new Date(value));
const utc = (key) => Date.parse(`${key}T00:00:00Z`);
export const addDays = (days, from = dateKey()) => new Date(utc(from) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / DAY);
export const daysUntil = (expiryDate, today = dateKey()) => daysBetween(today, expiryDate);

/** Business rule: a batch is expired ON its expiry date. */
export const isExpired = (expiryDate, today) => daysUntil(expiryDate, today) <= 0;

/** Exclusive buckets, so a batch is counted exactly once. */
export function expiryBucket(expiryDate, today) {
  const days = daysUntil(expiryDate, today);
  if (days <= 0) return 'expired';
  if (days <= 30) return 'days1to30';
  if (days <= 60) return 'days31to60';
  if (days <= 90) return 'days61to90';
  return 'later';
}

export const inRange = (key, from, to) => (!from || key >= from) && (!to || key <= to);
