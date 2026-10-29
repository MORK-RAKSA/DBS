import momentkh from '@thyrith/momentkh';
import { isValidDateOnly } from '@/lib/date';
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
