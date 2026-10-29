import * as React from 'react';
import { Popover, PopoverTrigger, PopoverContent } from './popover';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { cambodiaToday, formatDate } from '@/lib/date';

export interface DatePickerProps {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  min?: string;
  max?: string;
  required?: boolean;
  id?: string;
}

export function DatePicker({
  value,
  onChange,
  placeholder,
  className,
  disabled,
  min,
  max,
  required,
  id,
}: DatePickerProps) {
  const { i18n } = useTranslation();
  const language = i18n.language.startsWith('km') ? 'km' : 'en';
  const [open, setOpen] = React.useState(false);

  // Parse the current value or default to today
  const parsedDate = React.useMemo(() => {
    if (!value) return null;
    const [y, m, d] = value.split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }, [value]);

  const [viewDate, setViewDate] = React.useState(() => parsedDate || new Date());

  // Keep viewDate updated when value changes from outside
  React.useEffect(() => {
    if (parsedDate) {
      setViewDate(parsedDate);
    }
  }, [parsedDate]);

  const currentYear = viewDate.getFullYear();
  const currentMonth = viewDate.getMonth();

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    setViewDate(new Date(currentYear, currentMonth - 1, 1));
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    setViewDate(new Date(currentYear, currentMonth + 1, 1));
  };

  const handleSelectDay = (day: number) => {
    const y = currentYear;
    const m = String(currentMonth + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    onChange(iso);
    setOpen(false);
  };

  const handleSelectToday = () => {
    const today = cambodiaToday();
    onChange(today);
    const [y, m, d] = today.split('-').map(Number);
    if (y && m) setViewDate(new Date(y, m - 1, d || 1));
    setOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    setOpen(false);
  };

  // Month and calendar math
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(currentYear, currentMonth, 1).getDay(); // 0 is Sunday
  const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

  // Khmer / English month names
  const monthNamesKm = [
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
  const monthNamesEn = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const monthLabel = language === 'km' ? monthNamesKm[currentMonth] : monthNamesEn[currentMonth];

  const weekdayHeaders =
    language === 'km'
      ? ['អា', 'ច', 'អ', 'ព', 'ព្រ', 'សុ', 'ស']
      : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  const todayStr = cambodiaToday();

  // Year choices for quick selection
  const yearOptions = React.useMemo(() => {
    const baseYear = new Date().getFullYear();
    const years: number[] = [];
    for (let y = baseYear - 20; y <= baseYear + 10; y++) {
      years.push(y);
    }
    return years;
  }, []);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          className={cn(
            'flex h-9 w-full items-center justify-between rounded-md border border-input bg-card px-3 py-1 text-sm shadow-xs transition-colors',
            'hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
            disabled && 'cursor-not-allowed opacity-50',
            !value && 'text-muted-foreground',
            className,
          )}
        >
          <span className="truncate">
            {value
              ? formatDate(value, language)
              : placeholder || (language === 'km' ? 'ជ្រើសរើសថ្ងៃ…' : 'Select date…')}
          </span>
          <div className="flex items-center gap-1 shrink-0 text-muted-foreground">
            {value && !required ? (
              <span
                role="button"
                tabIndex={0}
                onClick={handleClear}
                className="rounded-full p-0.5 hover:bg-muted hover:text-foreground"
                title="Clear date"
              >
                <X className="size-3.5" />
              </span>
            ) : null}
            <Calendar className="size-4 opacity-75" />
          </div>
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={4}
        className="w-72 rounded-xl border border-primary/10 bg-card p-3 shadow-lg outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
      >
        {/* Header with Month & Year and Navigation */}
        <div className="flex items-center justify-between pb-2 mb-2 border-b">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            aria-label="Previous month"
          >
            <ChevronLeft className="size-4" />
          </button>

          <div className="flex items-center gap-1 font-semibold text-xs text-foreground">
            <span>{monthLabel}</span>
            <select
              value={currentYear}
              onChange={(e) => setViewDate(new Date(Number(e.target.value), currentMonth, 1))}
              className="bg-transparent font-semibold cursor-pointer rounded px-1 py-0.5 hover:bg-muted/50 focus:outline-none"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y} className="bg-card text-foreground">
                  {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleNextMonth}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            aria-label="Next month"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>

        {/* Weekday column headers */}
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground mb-1">
          {weekdayHeaders.map((header, i) => (
            <span key={i} className="py-1">
              {header}
            </span>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {/* Prev month fill */}
          {Array.from({ length: firstDayOfWeek }).map((_, i) => {
            const day = daysInPrevMonth - firstDayOfWeek + i + 1;
            return (
              <span
                key={`prev-${i}`}
                className="flex h-8 items-center justify-center text-muted-foreground/30 pointer-events-none select-none text-[11px]"
              >
                {day}
              </span>
            );
          })}

          {/* Current month days */}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const dayStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const isSelected = value === dayStr;
            const isToday = todayStr === dayStr;
            const isBeforeMin = min && dayStr < min;
            const isAfterMax = max && dayStr > max;
            const isDisabled = Boolean(isBeforeMin || isAfterMax);

            return (
              <button
                key={day}
                type="button"
                disabled={isDisabled}
                onClick={() => handleSelectDay(day)}
                className={cn(
                  'flex h-8 items-center justify-center rounded-lg text-xs font-medium transition-all',
                  isSelected
                    ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                    : isToday
                      ? 'border border-primary/60 text-primary font-semibold hover:bg-primary/10'
                      : 'text-foreground hover:bg-muted hover:text-foreground',
                  isDisabled && 'cursor-not-allowed opacity-30 hover:bg-transparent',
                )}
              >
                {day}
              </button>
            );
          })}
        </div>

        {/* Footer with Today shortcut */}
        <div className="flex items-center justify-between border-t mt-3 pt-2 text-xs">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleSelectToday}
            className="h-7 px-2 text-xs font-medium text-primary hover:text-primary hover:bg-primary/10"
          >
            {language === 'km' ? 'ថ្ងៃនេះ' : 'Today'}
          </Button>
          {value && !required ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            >
              {language === 'km' ? 'សម្អាត' : 'Clear'}
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
