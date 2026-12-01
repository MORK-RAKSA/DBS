import { classLabel } from '@/lib/school-labels';
import { gradeLabel } from '@/lib/school-labels';
import { cambodianHolidays, cambodianHolidaysOn } from '@/lib/cambodian-holidays';
import { calendarMonthCells, khmerLunarDate, khmerDigits, khmerGregorianDate } from '@/lib/khmer-calendar';
import { calendarEventsOn, isExpectedSchoolDay, isSchoolWeekday } from '@/services/db/rules';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Pencil } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Field, FormGrid } from '@/components/forms/field';
import { Badge } from '@/components/ui/primitives';
import { EmptyState } from '@/components/feedback/empty-state';
import {
  useCollection,
  useSchool,
  useSelectedAcademicYear,
  useClassesForYear,
  useTeacherScope,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import {
  addDaysOnly,
  cambodiaToday,
  formatDate,
  isoWeekday,
  parseDateOnly,
  toDateOnly,
} from '@/lib/date';
import { GRADES } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { CalendarEventType, EntityOf } from '@/types/domain';
import { CALENDAR_EVENT_TYPES } from '@/types/domain';

const TYPE_STYLES: Record<CalendarEventType, string> = {
  PUBLIC_HOLIDAY: 'bg-destructive/10 text-destructive border-destructive/30',
  SCHOOL_VACATION: 'bg-warning/15 text-warning-foreground border-warning/40 dark:text-warning',
  SEMESTER_BREAK: 'bg-info/10 text-info border-info/30',
  SPECIAL_CLOSURE: 'bg-muted text-muted-foreground border-border',
  MAKEUP_DAY: 'bg-success/12 text-success border-success/30',
  EXAM_PERIOD: 'bg-secondary text-secondary-foreground border-border',
  SCHOOL_EVENT: 'bg-primary/10 text-primary border-primary/30',
};

const DAY_LABELS = ['1', '2', '3', '4', '5', '6', '7'] as const;

export function CalendarPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const allEvents = useCollection('calendarEvents');
  const selectedYear = useSelectedAcademicYear();
  const allClasses = useClassesForYear(selectedYear?.id);
  const { assignedClassIds } = useTeacherScope();
  const classes = allClasses.filter((item) => !assignedClassIds || assignedClassIds.has(item.id));
  const [classId, setClassId] = useState('ALL');
  const selectedClass = classes.find((item) => item.id === classId);
  const calendarScope = selectedClass
    ? { classIds: [selectedClass.id], gradeNumber: selectedClass.gradeNumber }
    : {};
  const events = allEvents.filter(
    (event) =>
      (!event.classIds.length && !event.gradeNumbers.length) ||
      (selectedClass &&
        (event.classIds.includes(selectedClass.id) ||
          event.gradeNumbers.includes(selectedClass.gradeNumber))),
  );
  const school = useSchool();
  const { can } = usePermissions();
  const today = cambodiaToday();
  const [cursor, setCursor] = useState(() => `${today.slice(0, 7)}-01`);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EntityOf<'calendarEvents'> | null>(null);
  const [selectedDate, setSelectedDate] = useState(today);
  const isWeeklyDayOff = (date: string) => Boolean(school) && !isSchoolWeekday(school, isoWeekday(date));

  const monthStart = parseDateOnly(cursor);
  const year = monthStart.getFullYear();
  const month = monthStart.getMonth();
  const cells = calendarMonthCells(cursor);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, EntityOf<'calendarEvents'>[]>();
    for (const event of events) {
      let date = event.startDate;
      let guard = 0;
      while (date <= event.endDate && guard < 400) {
        const list = map.get(date) ?? [];
        list.push(event);
        map.set(date, list);
        date = addDaysOnly(date, 1);
        guard += 1;
      }
    }
    return map;
  }, [events]);

  const upcoming = useMemo(
    () =>
      [
        ...events,
        ...cambodianHolidays.map((holiday) => ({
          ...holiday,
          id: `national-${holiday.startDate}-${holiday.titleEn}`,
          type: 'PUBLIC_HOLIDAY' as const,
        })),
      ]
        .filter((event) => event.endDate >= today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate))
        .slice(0, 8),
    [events, today],
  );

  function shiftMonth(delta: number) {
    const next = new Date(year, month + delta, 1);
    setCursor(toDateOnly(next));
  }

  return (
    <div>
      <PageHeader
        title={t('calendar.title')}
        subtitle={t('calendar.subtitle')}
        actions={
          can('CALENDAR_MANAGE') ? (
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus className="size-4" />
              {t('calendar.add')}
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">{t('dashboard.filterClass')}</span>
        <Select value={classId} onValueChange={setClassId}>
          <SelectTrigger className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t('calendar.generalCalendar')}</SelectItem>
            {classes.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {classLabel(item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">
              {language === 'km'
                ? khmerGregorianDate(cursor, true)
                : new Intl.DateTimeFormat('en-GB', {
                    month: 'long',
                    year: 'numeric',
                    timeZone: 'Asia/Phnom_Penh',
                  }).format(parseDateOnly(cursor))}
            </CardTitle>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => shiftMonth(-1)}
                aria-label={t('common.previous')}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedDate(today);
                  setCursor(`${today.slice(0, 7)}-01`);
                }}
              >
                {t('common.today')}
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => shiftMonth(1)}
                aria-label={t('common.next')}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {DAY_LABELS.map((day) => (
                <div key={day} className="py-1">
                  {t(`weekdays.short.${day}`)}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((date, index) => {
                if (!date)
                  return (
                    <div key={`empty-${index}`} className="min-h-[72px] rounded-md bg-muted/20" />
                  );
                const holidays = cambodianHolidaysOn(date);
                const dayEvents = [
                  ...holidays.map((holiday) => ({
                    ...holiday,
                    id: `national-${holiday.titleEn}`,
                    type: 'PUBLIC_HOLIDAY' as const,
                  })),
                  ...(eventsByDate.get(date) ?? []),
                ];
                const isSchoolDay = isExpectedSchoolDay(date, school, events, calendarScope);
                const closure =
                  calendarEventsOn(events, date, calendarScope).some((event) =>
                    [
                      'PUBLIC_HOLIDAY',
                      'SCHOOL_VACATION',
                      'SEMESTER_BREAK',
                      'SPECIAL_CLOSURE',
                    ].includes(event.type),
                  ) && !isSchoolDay;
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setSelectedDate(date)}
                    aria-pressed={date === selectedDate}
                    aria-current={date === today ? 'date' : undefined}
                    className={cn(
                      'min-h-[108px] rounded-lg border p-2 text-left align-top transition-colors hover:border-primary/40',
                      date === today && 'border-primary ring-1 ring-primary/30',
                      date === selectedDate && 'ring-2 ring-primary',
                      !isSchoolDay && 'bg-muted/30',
                      isWeeklyDayOff(date) && 'border-b-2 border-b-muted-foreground',
                      (closure || holidays.length > 0) && 'bg-destructive/5',
                    )}
                  >
                    <span
                      className={cn('text-xs font-medium', !isSchoolDay && 'text-muted-foreground')}
                    >
                      {language === 'km'
                        ? khmerDigits(Number(date.slice(8, 10)))
                        : Number(date.slice(8, 10))}
                    </span>
                    <span className="mt-1 block text-[10px] leading-relaxed text-muted-foreground">
                      {khmerLunarDate(date)}
                    </span>
                    <span
                      className={cn(
                        'mt-1 inline-flex rounded px-1 py-0.5 text-[10px] font-semibold',
                        isSchoolDay
                          ? 'bg-success/10 text-success'
                          : 'bg-destructive/10 text-destructive',
                      )}
                    >
                      {t(isSchoolDay ? 'calendar.schoolDay' : 'calendar.offDay')}
                    </span>
                    {isWeeklyDayOff(date) ? <span className="sr-only">{t('calendar.weeklyDayOff')}</span> : null}
                    <div className="mt-1 space-y-0.5">
                      {dayEvents.slice(0, 2).map((event) => (
                        <span
                          key={event.id}
                          className={cn(
                            'block truncate rounded px-1 py-0.5 text-[10px] leading-tight',
                            TYPE_STYLES[event.type],
                          )}
                        >
                          {language === 'km' ? event.titleKm : event.titleEn}
                        </span>
                      ))}
                      {dayEvents.length > 2 ? (
                        <span className="block text-[10px] text-muted-foreground">
                          +{dayEvents.length - 2}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="size-2.5 rounded-sm bg-success/40" />
                {t('calendar.schoolDay')}
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2.5 rounded-sm border-b-2 border-muted-foreground bg-muted" />
                {t('calendar.weeklyDayOff')}
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2.5 rounded-sm bg-destructive/30" />
                {t('calendar.closure')} / {t('calendar.publicHoliday')}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">{t('calendar.khmerLunarHint')}</p>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">
                {language === 'km'
                  ? khmerGregorianDate(selectedDate)
                  : formatDate(selectedDate, language)}
              </CardTitle>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {khmerLunarDate(selectedDate, true)}
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <Badge
                variant={
                  isExpectedSchoolDay(selectedDate, school, events, calendarScope)
                    ? 'success'
                    : 'destructive'
                }
              >
                {t(
                  isExpectedSchoolDay(selectedDate, school, events, calendarScope)
                    ? 'calendar.schoolDay'
                    : 'calendar.offDay',
                )}
              </Badge>
              {isWeeklyDayOff(selectedDate) ? <p className="text-xs text-muted-foreground">{t('calendar.weeklyDayOff')}</p> : null}
              {cambodianHolidaysOn(selectedDate).map((holiday) => (
                <div key={holiday.titleEn} className="rounded-lg border border-destructive/30 p-3">
                  <p className="text-sm font-medium">{language === 'km' ? holiday.titleKm : holiday.titleEn}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{t('calendar.publicHoliday')}</p>
                </div>
              ))}
              {(eventsByDate.get(selectedDate) ?? []).map((event) => (
                <div key={event.id} className="rounded-lg border p-3">
                  <p className="text-sm font-medium">
                    {language === 'km' ? event.titleKm : event.titleEn}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t(`calendar.types.${event.type}`)}
                  </p>
                  {event.notes ? (
                    <p className="mt-2 text-xs text-muted-foreground">{event.notes}</p>
                  ) : null}
                  {can('CALENDAR_MANAGE') ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="mt-2"
                      onClick={() => {
                        setEditing(event);
                        setOpen(true);
                      }}
                    >
                      <Pencil className="size-3.5" />
                      {t('common.edit')}
                    </Button>
                  ) : null}
                </div>
              ))}
              {can('CALENDAR_MANAGE') ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditing(null);
                    setOpen(true);
                  }}
                >
                  <Plus className="size-4" />
                  {t('calendar.add')}
                </Button>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t('calendar.upcoming')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {upcoming.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('calendar.noEvents')}</p>
              ) : (
                upcoming.map((event) => (
                  <button
                    key={event.id}
                    type="button"
                    className="flex w-full items-start gap-2 rounded-md border p-2 text-left hover:border-primary/40"
                    onClick={() => {
                      setSelectedDate(event.startDate);
                      setCursor(`${event.startDate.slice(0, 7)}-01`);
                    }}
                  >
                    <CalendarDays className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium">
                        {language === 'km' ? event.titleKm : event.titleEn}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {language === 'km'
                          ? khmerGregorianDate(event.startDate)
                          : formatDate(event.startDate, language)}
                        {event.endDate !== event.startDate
                          ? ` – ${language === 'km' ? khmerGregorianDate(event.endDate) : formatDate(event.endDate, language)}`
                          : ''}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          <EventForm event={editing} initialDate={selectedDate} onClose={() => setOpen(false)} />
        ) : null}
      </Dialog>
    </div>
  );
}

export function EventForm({
  event,
  onClose,
  restrictTypes,
  initialDate,
}: {
  initialDate?: string;
  event: EntityOf<'calendarEvents'> | null;
  onClose: () => void;
  restrictTypes?: CalendarEventType[];
}) {
  const { t } = useTranslation();
  const types = restrictTypes ?? [...CALENDAR_EVENT_TYPES];
  const [titleKm, setTitleKm] = useState(event?.titleKm ?? '');
  const [titleEn, setTitleEn] = useState(event?.titleEn ?? '');
  const [type, setType] = useState<CalendarEventType>(event?.type ?? 'PUBLIC_HOLIDAY');
  const [startDate, setStartDate] = useState(event?.startDate ?? initialDate ?? cambodiaToday());
  const [endDate, setEndDate] = useState(event?.endDate ?? initialDate ?? cambodiaToday());
  const [gradeNumbers, setGradeNumbers] = useState<number[]>(event?.gradeNumbers ?? []);
  const [attendanceExpected, setAttendanceExpected] = useState(event?.attendanceExpected ?? false);
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      const payload = {
        titleKm,
        titleEn: titleEn || titleKm,
        type,
        startDate,
        endDate,
        gradeNumbers,
        classIds: event?.classIds ?? [],
        attendanceExpected,
        notes,
      };
      if (event) {
        await db.repos.calendarEvents.update(event.id, payload);
      } else {
        await db.repos.calendarEvents.create(payload);
      }
      toast.success(t('common.savedLocally'));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!event) return;
    setBusy(true);
    try {
      await getDb().repos.calendarEvents.remove(event.id);
      toast.success(t('common.savedLocally'));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{event ? t('calendar.edit') : t('calendar.add')}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4">
        <FormGrid>
          <Field label={t('calendar.titleKm')} required>
            <Input value={titleKm} onChange={(e) => setTitleKm(e.target.value)} />
          </Field>
          <Field label={t('calendar.titleEn')}>
            <Input value={titleEn} onChange={(e) => setTitleEn(e.target.value)} />
          </Field>
          <Field label={t('calendar.type')} required>
            <Select value={type} onValueChange={(value) => setType(value as CalendarEventType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {types.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`calendar.types.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('calendar.startDate')} required>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
            />
          </Field>
          <Field label={t('calendar.endDate')} required>
            <Input
              type="date"
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </Field>
        </FormGrid>
        <Field label={t('calendar.grades')}>
          <div className="flex flex-wrap gap-1.5">
            {GRADES.map((grade) => (
              <button
                key={grade}
                type="button"
                onClick={() =>
                  setGradeNumbers((value) =>
                    value.includes(grade)
                      ? value.filter((item) => item !== grade)
                      : [...value, grade],
                  )
                }
                className={cn(
                  'min-h-8 rounded-md border px-2 text-xs font-medium transition-colors',
                  gradeNumbers.includes(grade)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'hover:border-primary/50',
                )}
              >
                {gradeLabel(grade)}
              </button>
            ))}
          </div>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 rounded border-input"
            checked={attendanceExpected}
            onChange={(e) => setAttendanceExpected(e.target.checked)}
          />
          {t('calendar.attendanceExpected')}
        </label>
        <p className="-mt-2 text-[11px] text-muted-foreground">{t('calendar.attendanceHint')}</p>
        <Field label={t('common.notes')}>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </Field>
        {error ? (
          <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p>
        ) : null}
      </div>
      <DialogFooter>
        {event ? (
          <Button variant="destructive" onClick={remove} disabled={busy}>
            {t('common.delete')}
          </Button>
        ) : null}
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button onClick={submit} loading={busy} disabled={!titleKm.trim() || endDate < startDate}>
          {t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function VacationPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const events = useCollection('calendarEvents');
  const { can } = usePermissions();
  const today = cambodiaToday();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EntityOf<'calendarEvents'> | null>(null);

  const closures = events.filter((event) =>
    ['PUBLIC_HOLIDAY', 'SCHOOL_VACATION', 'SEMESTER_BREAK', 'SPECIAL_CLOSURE'].includes(event.type),
  );
  const active = closures.filter((event) => event.startDate <= today && event.endDate >= today);
  const upcoming = closures
    .filter((event) => event.startDate > today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = closures
    .filter((event) => event.endDate < today)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .slice(0, 12);

  function renderGroup(title: string, items: EntityOf<'calendarEvents'>[], tone: string) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">
            {title}{' '}
            <span className="ml-1 text-xs font-normal text-muted-foreground">({items.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('vacations.none')}</p>
          ) : (
            items.map((event) => (
              <button
                key={event.id}
                type="button"
                onClick={() => {
                  setEditing(event);
                  setOpen(true);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-md border p-2.5 text-left hover:border-primary/40"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {language === 'km' ? event.titleKm : event.titleEn}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {language === 'km'
                      ? khmerGregorianDate(event.startDate)
                      : formatDate(event.startDate, language)}{' '}
                    –{' '}
                    {language === 'km'
                      ? khmerGregorianDate(event.endDate)
                      : formatDate(event.endDate, language)}
                  </p>
                </div>
                <Badge variant="outline" className={cn('shrink-0 text-[10px]', tone)}>
                  {t(`calendar.types.${event.type}`)}
                </Badge>
              </button>
            ))
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div>
      <PageHeader
        title={t('vacations.title')}
        subtitle={t('vacations.subtitle')}
        actions={
          can('CALENDAR_MANAGE') ? (
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus className="size-4" />
              {t('vacations.addHoliday')}
            </Button>
          ) : null
        }
      />
      <p className="mb-4 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        {t('vacations.attendanceBlocked')}
      </p>
      {closures.length === 0 ? (
        <EmptyState title={t('vacations.none')} description={t('calendar.lunarNote')} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {renderGroup(t('vacations.active'), active, 'border-success/40 text-success')}
          {renderGroup(t('vacations.upcoming'), upcoming, 'border-info/40 text-info')}
          {renderGroup(t('vacations.past'), past, 'text-muted-foreground')}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          <EventForm
            event={editing}
            onClose={() => setOpen(false)}
            restrictTypes={[
              'PUBLIC_HOLIDAY',
              'SCHOOL_VACATION',
              'SEMESTER_BREAK',
              'SPECIAL_CLOSURE',
              'MAKEUP_DAY',
            ]}
          />
        ) : null}
      </Dialog>
    </div>
  );
}
