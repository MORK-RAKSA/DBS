import momentkh from '@thyrith/momentkh';
import { isValidDateOnly, isoWeekday, parseDateOnly } from '@/lib/date';
export function khmerLunarDate(date: string, full = false): string {
  if (!isValidDateOnly(date)) return '';
  const [year, month, day] = date.split('-').map(Number);
  try {
    const result = momentkh.fromGregorian(year!, month!, day!);
    if (full) return momentkh.format(result);
    const lunar = result.khmer;
    const digits = String(lunar.day).replace(/\d/g, (value) => '០១២៣៤៥៦៧៨៩'[Number(value)]!);
    return `${digits}${lunar.moonPhaseName} ${lunar.monthName}`;
  } catch {
    return '';
  }
}

const KHMER_MONTHS = [
  'មករា',
  'កុម្ភៈ',
  'មីនា',
  'មេសា',
  'ឧសភា',
  'មិថុនា',
  'កក្កដា',
  'សីហា',
  'កញ្ញា',
  'តុលា',
  'វិច្ឆិកា',
  'ធ្នូ',
];
export function khmerDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => '០១២៣៤៥៦៧៨៩'[Number(digit)]!);
}
/** Explicit labels also work in desktop engines without Khmer Intl locale data. */
export function khmerGregorianDate(date: string, monthOnly = false): string {
  if (!isValidDateOnly(date)) return date;
  const [year, month, day] = date.split('-').map(Number);
  return `${monthOnly ? '' : `${khmerDigits(day!)} `}${KHMER_MONTHS[month! - 1]} ${khmerDigits(year!)}`;
}

export function calendarMonthCells(monthStart: string): (string | null)[] {
  const start = parseDateOnly(monthStart);
  const dayCount = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const leading = isoWeekday(monthStart) - 1;
  const size = Math.ceil((leading + dayCount) / 7) * 7;
  return Array.from({ length: size }, (_, index) => {
    const day = index - leading + 1;
    return day >= 1 && day <= dayCount
      ? `${monthStart.slice(0, 7)}-${String(day).padStart(2, '0')}`
      : null;
  });
}
