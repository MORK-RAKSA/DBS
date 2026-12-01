import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cambodianHolidaysOn } from '@/lib/cambodian-holidays';
import { cambodiaToday, formatDate, isoWeekday, parseDateOnly, toDateOnly } from '@/lib/date';
import { calendarMonthCells, khmerDigits, khmerGregorianDate, khmerLunarDate } from '@/lib/khmer-calendar';
import { cn } from '@/lib/utils';
import { isSchoolWeekday } from '@/services/db/rules';
import type { CalendarEvent, SchoolProfile } from '@/types/domain';

export function DashboardCalendar({ events, school }: { events: CalendarEvent[]; school: SchoolProfile | null }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith('km') ? 'km' : 'en';
  const today = cambodiaToday();
  const [selected, setSelected] = useState(today);
  const monthStart = `${selected.slice(0, 7)}-01`;
  const monthLabel = language === 'km'
    ? khmerGregorianDate(monthStart, true)
    : new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(parseDateOnly(monthStart));
  const dateLabel = (date: string) => language === 'km' ? khmerGregorianDate(date) : formatDate(date, language);
  const eventsOn = (date: string) => events.filter((event) => event.startDate <= date && date <= event.endDate);
  const selectedHolidays = cambodianHolidaysOn(selected);
  const selectedEvents = eventsOn(selected);
  const isWeeklyDayOff = (date: string) => Boolean(school) && !isSchoolWeekday(school, isoWeekday(date));

  function changeMonth(offset: number) {
    const start = parseDateOnly(monthStart);
    setSelected(toDateOnly(new Date(start.getFullYear(), start.getMonth() + offset, 1)));
  }

  return (
    <div className="@container/calendar">
      <div className="grid items-start gap-4 @min-[36rem]/calendar:grid-cols-2">
        <div className="min-w-0">
          <div className="mb-2 flex items-center justify-between gap-2">
            <Button variant="outline" size="icon-sm" onClick={() => changeMonth(-1)} aria-label={t('common.previous')}>
              <ChevronLeft />
            </Button>
            <h3 className="text-sm font-semibold" aria-live="polite">{monthLabel}</h3>
            <Button variant="outline" size="icon-sm" onClick={() => changeMonth(1)} aria-label={t('common.next')}>
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {Array.from({ length: 7 }, (_, index) => index + 1).map((day) => (
              <span key={day} className="text-[10px] text-muted-foreground">{t(`weekdays.short.${day}`)}</span>
            ))}
            {calendarMonthCells(monthStart).map((date, index) => {
              if (!date) return <span key={`empty-${index}`} />;
              const holiday = cambodianHolidaysOn(date).length > 0;
              const weeklyDayOff = isWeeklyDayOff(date);
              const scheduled = eventsOn(date).length > 0;
              return (
                <button
                  key={date}
                  type="button"
                  aria-pressed={date === selected}
                  aria-current={date === today ? 'date' : undefined}
                  aria-label={[
                    dateLabel(date),
                    weeklyDayOff && t('calendar.weeklyDayOff'),
                    holiday && t('calendar.publicHoliday'),
                    scheduled && t('calendar.types.SCHOOL_EVENT'),
                  ].filter(Boolean).join(', ')}
                  onClick={() => setSelected(date)}
                  className={cn(
                    'flex min-h-9 flex-col items-center justify-center gap-0.5 rounded-md border border-transparent text-xs hover:bg-muted',
                    weeklyDayOff && 'border-b-2 border-b-muted-foreground bg-muted text-muted-foreground',
                    holiday && 'bg-destructive/10 text-destructive',
                    date === today && 'font-bold',
                    date === selected && 'ring-1 ring-primary',
                  )}
                >
                  {language === 'km' ? khmerDigits(Number(date.slice(8))) : Number(date.slice(8))}
                  {scheduled ? <span aria-hidden className="size-1 rounded-full bg-primary" /> : null}
                </button>
              );
            })}
          </div>
          {school ? (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span aria-hidden className="size-3 rounded-sm border-b-2 border-muted-foreground bg-muted" />
              {t('calendar.weeklyDayOff')}
            </p>
          ) : null}
        </div>
        <div className="min-w-0 space-y-2 rounded-lg border p-3" aria-live="polite">
          <p className="text-sm font-medium">{dateLabel(selected)}</p>
          <p lang="km" className="text-xs text-muted-foreground">{khmerLunarDate(selected, true)}</p>
          {isWeeklyDayOff(selected) ? <p className="text-xs text-muted-foreground">{t('calendar.weeklyDayOff')}</p> : null}
          {selectedHolidays.map((holiday) => (
            <p key={holiday.titleEn} className="rounded bg-destructive/10 px-2 py-1 text-xs text-destructive">
              {language === 'en' ? <span className="block font-medium">{holiday.titleEn}</span> : null}
              <span lang="km" className="block">{holiday.titleKm}</span>
            </p>
          ))}
          {selectedEvents.map((event) => (
            <p key={event.id} className="rounded bg-primary/10 px-2 py-1 text-xs text-primary">
              {language === 'km' ? event.titleKm : event.titleEn || event.titleKm}
            </p>
          ))}
          {!selectedHolidays.length && !selectedEvents.length ? (
            <p className="text-xs text-muted-foreground">{t('calendar.noEvents')}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
