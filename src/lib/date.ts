/**
 * Date handling for Cambodian schools.
 *
 * Calendar dates in the domain are plain `YYYY-MM-DD` strings interpreted in
 * Asia/Phnom_Penh. We never derive an attendance date from a UTC timestamp by
 * slicing an ISO string, because Cambodia is UTC+7 and a timestamp at 00:30
 * local time is still the previous day in UTC.
 */
import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  format,
  parse,
  parseISO,
  startOfWeek,
} from 'date-fns';

export const SCHOOL_TIMEZONE = 'Asia/Phnom_Penh';
export const KHMER_LOCALE = 'km-KH';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function isDateOnly(value: unknown): value is string {
  return typeof value === 'string' && DATE_ONLY.test(value) && isValidDateOnly(value);
}

export function isValidDateOnly(value: string): boolean {
  if (!DATE_ONLY.test(value)) return false;
  const date = parse(value, 'yyyy-MM-dd', new Date());
  return !Number.isNaN(date.getTime()) && format(date, 'yyyy-MM-dd') === value;
}

/** Parses a calendar date as local wall time (no UTC shift). */
export function parseDateOnly(value: string): Date {
  return parse(value, 'yyyy-MM-dd', new Date());
}

export function toDateOnly(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/** Local calendar date in Cambodia for a UTC instant. */
export function cambodiaToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHOOL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const lookup = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${lookup('year')}-${lookup('month')}-${lookup('day')}`;
}

export function cambodiaNowTime(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: SCHOOL_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
}

export function addDaysOnly(value: string, days: number): string {
  return toDateOnly(addDays(parseDateOnly(value), days));
}

export function daysBetween(start: string, end: string): number {
  return differenceInCalendarDays(parseDateOnly(end), parseDateOnly(start));
}

export function enumerateDates(start: string, end: string): string[] {
  if (!isValidDateOnly(start) || !isValidDateOnly(end) || daysBetween(start, end) < 0) return [];
  return eachDayOfInterval({ start: parseDateOnly(start), end: parseDateOnly(end) }).map(toDateOnly);
}

/** ISO weekday: Monday = 1 … Sunday = 7. */
export function isoWeekday(value: string): number {
  return Number(format(parseDateOnly(value), 'i'));
}

export function formatDate(value: string, language: 'km' | 'en' = 'km'): string {
  if (!isValidDateOnly(value)) return value;
  const date = parseDateOnly(value);
  return new Intl.DateTimeFormat(language === 'km' ? 'km-KH' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: SCHOOL_TIMEZONE,
  }).format(date);
}

export function formatDateLong(value: string, language: 'km' | 'en' = 'km'): string {
  if (!isValidDateOnly(value)) return value;
  const date = parseDateOnly(value);
  return new Intl.DateTimeFormat(language === 'km' ? 'km-KH' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: SCHOOL_TIMEZONE,
  }).format(date);
}

export function formatDateTime(value: string | null | undefined, language: 'km' | 'en' = 'km'): string {
  if (!value) return '—';
  const date = parseISO(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(language === 'km' ? 'km-KH' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: SCHOOL_TIMEZONE,
  }).format(date);
}

export function generateAcademicYearLabel(start: string, end: string): string {
  if (!isValidDateOnly(start) || !isValidDateOnly(end)) return '';
  const startYear = parseDateOnly(start).getFullYear();
  const endYear = parseDateOnly(end).getFullYear();
  return `${startYear}–${endYear}`;
}

export function monthKey(value: string): string {
  return value.slice(0, 7);
}

export function startOfIsoWeek(value: string): string {
  return toDateOnly(startOfWeek(parseDateOnly(value), { weekStartsOn: 1 }));
}

export const WEEKDAY_KEYS = [
  'weekdays.monday',
  'weekdays.tuesday',
  'weekdays.wednesday',
  'weekdays.thursday',
  'weekdays.friday',
  'weekdays.saturday',
  'weekdays.sunday',
] as const;

export function weekdayKey(day: number): string {
  return WEEKDAY_KEYS[Math.min(Math.max(day, 1), 7) - 1] ?? WEEKDAY_KEYS[0];
}

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function dateRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function nowIso(): string {
  return new Date().toISOString();
}
