import { useTranslation } from 'react-i18next';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const CURRENT_YEAR = new Date().getFullYear();
const MIN_YEAR = CURRENT_YEAR - 100;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 30;
}

const MONTH_KEYS = [
  'months.january',
  'months.february',
  'months.march',
  'months.april',
  'months.may',
  'months.june',
  'months.july',
  'months.august',
  'months.september',
  'months.october',
  'months.november',
  'months.december',
];

/**
 * Date-of-birth picker with separate day, month and year dropdowns.
 *
 * A plain text field is hard to fill in reliably on a phone or with a Khmer
 * keyboard, so the date is chosen from lists instead. The value is kept as an
 * ISO `YYYY-MM-DD` string to match the domain schema.
 */
export function DateOfBirthPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [year, month, day] = value ? value.split('-').map(Number) : [0, 0, 0];
  const safeYear = year || CURRENT_YEAR;
  const safeMonth = month || 1;
  const dayCount = daysInMonth(safeYear, safeMonth);
  const safeDay = Math.min(day || 1, dayCount);

  function build(nextYear: number, nextMonth: number, nextDay: number): string {
    const clampedDay = Math.min(nextDay, daysInMonth(nextYear, nextMonth));
    return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  }

  return (
    <div className="grid grid-cols-3 gap-2">
      <Select value={String(safeDay)} onValueChange={(next) => onChange(build(safeYear, safeMonth, Number(next)))}>
        <SelectTrigger aria-label={t('common.day')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: dayCount }, (_, index) => index + 1).map((d) => (
            <SelectItem key={d} value={String(d)}>
              {String(d).padStart(2, '0')}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={String(safeMonth)} onValueChange={(next) => onChange(build(safeYear, Number(next), safeDay))}>
        <SelectTrigger aria-label={t('common.month')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MONTH_KEYS.map((key, index) => (
            <SelectItem key={key} value={String(index + 1)}>
              {t(key)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={String(safeYear)} onValueChange={(next) => onChange(build(Number(next), safeMonth, safeDay))}>
        <SelectTrigger aria-label={t('common.year')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: CURRENT_YEAR - MIN_YEAR + 1 }, (_, index) => CURRENT_YEAR - index).map((y) => (
            <SelectItem key={y} value={String(y)}>
              {y}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
