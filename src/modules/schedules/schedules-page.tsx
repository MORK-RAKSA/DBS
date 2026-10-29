import { teacherHasSubject } from '@/lib/teacher-subjects';
import {
  entryCoversPeriod,
  scheduleSpan,
  lessonSpansOverlap,
  lessonMinutes,
} from '@/lib/schedule-span';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Printer,
  Settings2,
  Trash2,
  Plus,
  Calendar,
  Users,
  Clock,
  AlertTriangle,
  GraduationCap,
  Eye,
  LayoutGrid,
  BarChart3,
  BookOpen,
  Coffee,
  Star,
  Phone,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { subjectColor } from '@/lib/subject-colors';
import { ClassAcademicConfig } from '@/components/forms/class-academic-config';
import { classLabel, gradeLabel } from '@/lib/school-labels';
import { Combobox } from '@/components/ui/combobox';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Badge,
  Checkbox,
  Progress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/primitives';
import { EmptyState } from '@/components/feedback/empty-state';
import { Field, FormGrid } from '@/components/forms/field';
import {
  useClassesForYear,
  useCollection,
  useSchool,
  useSelectedAcademicYear,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb, saveSchoolProfile } from '@/services/runtime';
import { uuid } from '@/lib/id';
import { nowIso, weekdayKey, cambodiaToday, isoWeekday } from '@/lib/date';
import { errorMessage, cn } from '@/lib/utils';
import { schedulePeriod, type EntityOf, type SchedulePeriod } from '@/types/domain';

type ViewMode = 'class' | 'teacher' | 'campus' | 'workload';

export type EducationStage = 'kindergarten' | 'primary' | 'lowerSecondary' | 'highSchool';

export function getEducationStage(gradeNumber: number): EducationStage {
  if (gradeNumber === 0) return 'kindergarten';
  if (gradeNumber <= 6) return 'primary';
  if (gradeNumber <= 9) return 'lowerSecondary';
  return 'highSchool';
}

export const STAGE_CONFIG: Record<EducationStage, { labelKm: string; labelEn: string }> = {
  kindergarten: { labelKm: 'ថ្នាក់មត្តេយ្យ', labelEn: 'Kindergarten' },
  primary: { labelKm: 'បឋមសិក្សា (ថ្នាក់ទី ១ – ៦)', labelEn: 'Primary School (Grades 1–6)' },
  lowerSecondary: {
    labelKm: 'អនុវិទ្យាល័យ (ថ្នាក់ទី ៧ – ៩)',
    labelEn: 'Lower Secondary (Grades 7–9)',
  },
  highSchool: { labelKm: 'វិទ្យាល័យ (ថ្នាក់ទី ១០ – ១២)', labelEn: 'High School (Grades 10–12)' },
};

const STAGES: EducationStage[] = ['kindergarten', 'primary', 'lowerSecondary', 'highSchool'];

const WEEKLY_CAPACITY = 24;

const VIEW_TABS = [
  { key: 'class', icon: GraduationCap, label: 'schedule.byClass' },
  { key: 'teacher', icon: Users, label: 'schedule.byTeacher' },
  { key: 'campus', icon: LayoutGrid, label: 'schedule.campusOverview' },
  { key: 'workload', icon: BarChart3, label: 'schedule.teacherWorkload' },
] as const;

/** Monday = 1 … Sunday = 7 (matches weekdayKey). */
function todayDayOfWeek() {
  return isoWeekday(cambodiaToday());
}

function stageLabel(stage: EducationStage, language: 'km' | 'en') {
  return language === 'km' ? STAGE_CONFIG[stage].labelKm : STAGE_CONFIG[stage].labelEn;
}

/* ========================================================================= */
/*                              SMALL UI PIECES                              */
/* ========================================================================= */

function Avatar({ name, className }: { name?: string; className?: string }) {
  return (
    <div
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary',
        className,
      )}
    >
      {(name || '?')[0]}
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
      {children}
    </p>
  );
}

function loadColor(periods: number) {
  if (periods > WEEKLY_CAPACITY) return 'bg-amber-500';
  if (periods >= 16) return 'bg-emerald-500';
  return 'bg-primary';
}

function StageClassSelect({
  value,
  onChange,
  groupedClasses,
  language,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  groupedClasses: Record<EducationStage, EntityOf<'classes'>[]>;
  language: 'km' | 'en';
  placeholder?: string;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {STAGES.map((stage) => {
          const stageClasses = groupedClasses[stage];
          if (stageClasses.length === 0) return null;
          return (
            <SelectGroup key={stage}>
              <SelectLabel className="bg-muted/40 px-2 py-1 text-[11px] font-semibold text-primary">
                {stageLabel(stage, language)}
              </SelectLabel>
              {stageClasses.map((cls) => (
                <SelectItem key={cls.id} value={cls.id}>
                  {gradeLabel(cls.gradeNumber, language)} · {cls.label}
                </SelectItem>
              ))}
            </SelectGroup>
          );
        })}
      </SelectContent>
    </Select>
  );
}

/** A filled lesson tile. */
function LessonTile({
  title,
  subtitle,
  colorClass,
  conflict,
  onClick,
  compact,
}: {
  title: string;
  subtitle: string;
  colorClass: string;
  conflict?: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative flex w-full flex-col justify-center rounded-lg border text-left transition-all',
        'hover:-translate-y-px hover:shadow-sm hover:brightness-[0.97]',
        compact ? 'min-h-11 px-2 py-1' : 'min-h-14 px-2.5 py-1.5',
        colorClass,
        conflict && 'border-destructive ring-1 ring-destructive/60',
      )}
    >
      <span className="flex items-center justify-between gap-1">
        <span
          className={cn(
            'block truncate font-semibold leading-tight',
            compact ? 'text-xs' : 'text-[13px]',
          )}
        >
          {title}
        </span>
        {conflict ? <AlertTriangle className="size-3 shrink-0 text-destructive" /> : null}
      </span>
      <span className="mt-0.5 block truncate text-[11px] leading-tight text-muted-foreground">
        {subtitle}
      </span>
    </button>
  );
}

/** An empty slot: invisible until hovered. */
function EmptyTile({
  editable,
  onClick,
  compact,
}: {
  editable: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  const size = compact ? 'min-h-11' : 'min-h-14';
  if (!editable) return <div className={cn('w-full rounded-lg', size)} />;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group flex w-full items-center justify-center rounded-lg border border-transparent text-muted-foreground/40 transition-colors',
        'hover:border-dashed hover:border-primary/40 hover:bg-primary/5 hover:text-primary',
        size,
      )}
    >
      <Plus className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

const thClass =
  'sticky top-0 z-10 bg-muted/40 px-3 py-2.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground backdrop-blur';

/* ========================================================================= */
/*                               MAIN PAGE                                   */
/* ========================================================================= */

export function SchedulesPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith('km') ? 'km' : 'en';
  const school = useSchool();
  const year = useSelectedAcademicYear();
  const classes = useClassesForYear(year?.id);
  const teachers = useCollection('teachers');
  const subjects = useCollection('subjects');
  const entries = useCollection('scheduleEntries');
  const teachingAssignments = useCollection('teachingAssignments');
  const homeroomAssignments = useCollection('homeroomAssignments');
  const { can } = usePermissions();

  const [view, setView] = useState<ViewMode>('class');
  const [classId, setClassId] = useState(classes[0]?.id ?? '');
  const [teacherId, setTeacherId] = useState(teachers[0]?.id ?? '');
  const [teacherClassFilter, setTeacherClassFilter] = useState('ALL');
  const [campusDay, setCampusDay] = useState<number>(1);
  const [campusStageFilter, setCampusStageFilter] = useState<string>('ALL');
  const [sessionFilter, setSessionFilter] = useState('ALL');
  const [configOpen, setConfigOpen] = useState(false);
  const [academicClass, setAcademicClass] = useState<string | null>(null);
  const [editor, setEditor] = useState<{
    day: number;
    periodId: string;
    classId?: string;
    teacherId?: string;
    entry?: EntityOf<'scheduleEntries'>;
  } | null>(null);

  const today = todayDayOfWeek();
  const activeClassId = classId || classes[0]?.id || '';
  const activeTeacherId = teacherId || teachers[0]?.id || '';

  const activeClass = useMemo(
    () => classes.find((c) => c.id === activeClassId),
    [classes, activeClassId],
  );

  const activeTeacher = useMemo(
    () => teachers.find((tch) => tch.id === activeTeacherId),
    [teachers, activeTeacherId],
  );

  const groupedClasses = useMemo(() => {
    const groups: Record<EducationStage, EntityOf<'classes'>[]> = {
      kindergarten: [],
      primary: [],
      lowerSecondary: [],
      highSchool: [],
    };
    classes.forEach((c) => groups[getEducationStage(c.gradeNumber)].push(c));
    Object.values(groups).forEach((list) => {
      list.sort((a, b) => {
        if (a.gradeNumber !== b.gradeNumber) return a.gradeNumber - b.gradeNumber;
        return a.label.localeCompare(b.label);
      });
    });
    return groups;
  }, [classes]);

  const allPeriods = useMemo(
    () => [...(school?.periods ?? [])].sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [school?.periods],
  );

  const session = school?.attendanceSessions.find((item) => item.id === sessionFilter);
  const periods = session
    ? allPeriods.filter(
        (period) => period.startTime >= session.startTime && period.endTime <= session.endTime,
      )
    : allPeriods;

  const teachablePeriods = useMemo(() => periods.filter((p) => !p.isBreak), [periods]);

  const periodSession = (period: { startTime: string; endTime: string }) =>
    school?.attendanceSessions.find(
      (item) => period.startTime >= item.startTime && period.endTime <= item.endTime,
    );

  const sessionLabel = (period: { startTime: string; endTime: string }) => {
    const item = periodSession(period);
    return item ? (language === 'km' ? item.nameKm : item.nameEn) : t('sessions.outside');
  };

  const days = useMemo(() => {
    const base = school?.schoolDays ?? [1, 2, 3, 4, 5];
    const used = entries
      .filter((entry) => entry.academicYearId === year?.id)
      .map((entry) => entry.dayOfWeek);
    return [...new Set([...base, ...used])].sort((a, b) => a - b);
  }, [school?.schoolDays, entries, year?.id]);

  const teacherBelongingClasses = useMemo(() => {
    if (!activeTeacherId || !year?.id) return [];
    const classIdSet = new Set<string>();

    teachingAssignments
      .filter((a) => a.teacherId === activeTeacherId && a.academicYearId === year.id && !a.deleted)
      .forEach((a) => classIdSet.add(a.classId));

    entries
      .filter((e) => e.teacherId === activeTeacherId && e.academicYearId === year.id && !e.deleted)
      .forEach((e) => classIdSet.add(e.classId));

    classes
      .filter((c) => c.homeroomTeacherId === activeTeacherId)
      .forEach((c) => classIdSet.add(c.id));
    homeroomAssignments
      .filter((h) => h.teacherId === activeTeacherId && h.academicYearId === year.id && !h.deleted)
      .forEach((h) => classIdSet.add(h.classId));

    return classes
      .filter((c) => classIdSet.has(c.id))
      .map((cls) => {
        const clsEntries = entries.filter(
          (e) =>
            e.academicYearId === year.id &&
            e.teacherId === activeTeacherId &&
            e.classId === cls.id &&
            !e.deleted,
        );
        const subIds = new Set(clsEntries.map((e) => e.subjectId).filter(Boolean));
        const clsSubjects = subjects.filter((s) => subIds.has(s.id));
        return {
          class: cls,
          periodCount: clsEntries.reduce(
            (sum, item) => sum + (scheduleSpan(item, school?.periods ?? [])?.periodIds.length ?? 1),
            0,
          ),
          hours: Number(
            (
              clsEntries.reduce(
                (sum, item) => sum + lessonMinutes(item, school?.periods ?? []),
                0,
              ) / 60
            ).toFixed(1),
          ),
          subjects: clsSubjects,
          isHomeroom:
            cls.homeroomTeacherId === activeTeacherId ||
            homeroomAssignments.some(
              (h) =>
                h.classId === cls.id &&
                h.teacherId === activeTeacherId &&
                h.academicYearId === year.id &&
                !h.deleted,
            ),
        };
      });
  }, [
    activeTeacherId,
    year?.id,
    teachingAssignments,
    entries,
    classes,
    homeroomAssignments,
    subjects,
    school?.periods,
  ]);

  const classTeachers = useMemo(() => {
    if (!activeClassId || !year?.id) return [];
    const teacherMap = new Map<
      string,
      { teacher: EntityOf<'teachers'>; subjectNames: string[]; periodsCount: number }
    >();

    entries
      .filter((e) => e.classId === activeClassId && e.academicYearId === year.id && !e.deleted)
      .forEach((entry) => {
        if (!entry.teacherId) return;
        const tch = teachers.find((t) => t.id === entry.teacherId);
        if (!tch) return;
        const sub = subjects.find((s) => s.id === entry.subjectId);
        const subName = sub ? (language === 'km' ? sub.nameKm : sub.nameEn) : '';

        const existing = teacherMap.get(tch.id) ?? {
          teacher: tch,
          subjectNames: [],
          periodsCount: 0,
        };
        if (subName && !existing.subjectNames.includes(subName)) {
          existing.subjectNames.push(subName);
        }
        existing.periodsCount += lessonMinutes(entry, school?.periods ?? []) / 60;
        teacherMap.set(tch.id, existing);
      });

    return Array.from(teacherMap.values()).map((item) => ({
      ...item,
      periodsCount: Number(item.periodsCount.toFixed(1)),
    }));
  }, [activeClassId, year?.id, entries, teachers, subjects, language, school?.periods]);

  const classHomeroomTeacher = useMemo(() => {
    if (!activeClass) return null;
    const homeroomId =
      activeClass.homeroomTeacherId ||
      homeroomAssignments.find(
        (h) => h.classId === activeClass.id && h.academicYearId === year?.id && !h.deleted,
      )?.teacherId;
    return teachers.find((t) => t.id === homeroomId) ?? null;
  }, [activeClass, homeroomAssignments, year?.id, teachers]);

  const classScheduledCount = useMemo(() => {
    if (!activeClassId || !year?.id) return 0;
    return entries
      .filter((e) => e.classId === activeClassId && e.academicYearId === year.id && !e.deleted)
      .reduce(
        (sum, item) => sum + (scheduleSpan(item, school?.periods ?? [])?.periodIds.length ?? 1),
        0,
      );
  }, [activeClassId, year?.id, entries, school?.periods]);

  const totalPossiblePeriods = days.length * teachablePeriods.length;
  const classFillPercent =
    totalPossiblePeriods > 0 ? Math.round((classScheduledCount / totalPossiblePeriods) * 100) : 0;

  const teacherScheduledEntries = useMemo(() => {
    if (!activeTeacherId || !year?.id) return [];
    return entries.filter(
      (e) => e.teacherId === activeTeacherId && e.academicYearId === year.id && !e.deleted,
    );
  }, [activeTeacherId, year?.id, entries]);

  const teacherWeeklyPeriods = teacherScheduledEntries.reduce(
    (sum, item) => sum + (scheduleSpan(item, school?.periods ?? [])?.periodIds.length ?? 1),
    0,
  );
  const teacherWeeklyHours = Number(
    (
      teacherScheduledEntries.reduce(
        (sum, item) => sum + lessonMinutes(item, school?.periods ?? []),
        0,
      ) / 60
    ).toFixed(1),
  );
  const teacherFreePeriods = Math.max(0, totalPossiblePeriods - teacherWeeklyPeriods);

  const relevantEntries = useMemo(() => {
    if (!year?.id) return [];
    if (view === 'class') {
      return entries.filter(
        (e) => e.academicYearId === year.id && e.classId === activeClassId && !e.deleted,
      );
    }
    if (view === 'teacher') {
      return entries.filter((e) => {
        if (e.academicYearId !== year.id || e.teacherId !== activeTeacherId || e.deleted) {
          return false;
        }
        if (teacherClassFilter !== 'ALL' && e.classId !== teacherClassFilter) return false;
        return true;
      });
    }
    return [];
  }, [entries, year?.id, view, activeClassId, activeTeacherId, teacherClassFilter]);

  const mismatchedLessons = relevantEntries.filter(
    (entry) =>
      entry.teacherId &&
      entry.subjectId &&
      !teacherHasSubject(
        teachers.find((teacher) => teacher.id === entry.teacherId),
        entry.subjectId,
      ),
  );
  const mismatchedSubjects = [
    ...new Set(
      mismatchedLessons.map((entry) => {
        const subject = subjects.find((item) => item.id === entry.subjectId);
        return subject ? (language === 'km' ? subject.nameKm : subject.nameEn) : '—';
      }),
    ),
  ].join(', ');

  const cellFor = (day: number, periodId: string) =>
    relevantEntries.find(
      (entry) =>
        entry.dayOfWeek === day && entryCoversPeriod(entry, periodId, school?.periods ?? []),
    );

  const campusClasses = useMemo(() => {
    let result = [...classes].sort((a, b) => {
      if (a.gradeNumber !== b.gradeNumber) return a.gradeNumber - b.gradeNumber;
      return a.label.localeCompare(b.label);
    });
    if (campusStageFilter !== 'ALL') {
      result = result.filter((c) => getEducationStage(c.gradeNumber) === campusStageFilter);
    }
    if (sessionFilter !== 'ALL') {
      result = result.filter(
        (c) => !c.attendanceSessionId || c.attendanceSessionId === sessionFilter,
      );
    }
    return result;
  }, [classes, campusStageFilter, sessionFilter]);

  if (!year || classes.length === 0) {
    return <EmptyState title={t('schedule.noPeriods')} description={t('years.noYears')} />;
  }

  const goTeacher = (id: string) => {
    setTeacherId(id);
    setTeacherClassFilter('ALL');
    setView('teacher');
  };
  const goClass = (id: string) => {
    setClassId(id);
    setView('class');
  };

  return (
    <div className="space-y-5">
      {/* ───────────── Header ───────────── */}
      <div className="no-print">
        <PageHeader
          title={t('schedule.title')}
          subtitle={`${t('schedule.subtitle')} · ${year.label}`}
          actions={
            <div className="flex items-center gap-2">
              {view === 'class' && activeClass ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAcademicClass(activeClass.id)}
                >
                  <BookOpen className="size-4" />
                  <span className="hidden sm:inline">{t('academics.title')}</span>
                </Button>
              ) : null}
              {view === 'class' ? (
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer className="size-4" />
                  <span className="hidden sm:inline">{t('schedule.print')}</span>
                </Button>
              ) : null}
              {can('SETTINGS_MANAGE') ? (
                <Button variant="outline" size="sm" onClick={() => setConfigOpen(true)}>
                  <Settings2 className="size-4" />
                  <span className="hidden sm:inline">{t('schedule.configTitle')}</span>
                </Button>
              ) : null}
            </div>
          }
        />
      </div>

      {/* ───────────── Toolbar: view tabs + contextual filters ───────────── */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="inline-flex gap-0.5 rounded-xl bg-muted/60 p-1">
          {VIEW_TABS.map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              onClick={() => setView(key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all',
                view === key
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className={cn('size-3.5', view === key && 'text-primary')} />
              <span className="hidden md:inline">{t(label)}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {view === 'class' ? (
            <StageClassSelect
              value={activeClassId}
              onChange={setClassId}
              groupedClasses={groupedClasses}
              language={language}
              placeholder={t('schedule.selectClass')}
              className="h-9 w-52 bg-background text-sm"
            />
          ) : null}

          {view === 'teacher' ? (
            <>
              <Combobox
                value={activeTeacherId}
                onChange={setTeacherId}
                aria-label={t('schedule.selectTeacher')}
                options={teachers.map((teacher) => ({
                  value: teacher.id,
                  label: `${teacher.khmerName}${teacher.englishName ? ` (${teacher.englishName})` : ''}`,
                  hint: `${teacher.teacherCode} ${teacher.email || ''}`,
                }))}
                placeholder={t('schedule.selectTeacher')}
                searchPlaceholder={t('common.searchPlaceholder')}
                emptyText={t('common.noResults')}
                className="h-9 w-64 bg-background text-sm"
              />
              <Select value={teacherClassFilter} onValueChange={setTeacherClassFilter}>
                <SelectTrigger className="h-9 w-44 bg-background text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t('schedule.allClasses')}</SelectItem>
                  {teacherBelongingClasses.map((item) => (
                    <SelectItem key={item.class.id} value={item.class.id}>
                      {classLabel(item.class)} ({item.periodCount} {t('schedule.periods')})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          ) : null}

          {view === 'campus' ? (
            <>
              <div className="inline-flex gap-0.5 rounded-lg bg-muted/60 p-0.5">
                {days.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setCampusDay(day)}
                    className={cn(
                      'rounded-md px-2.5 py-1.5 text-xs font-medium transition-all',
                      campusDay === day
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {t(weekdayKey(day))}
                  </button>
                ))}
              </div>
              <Select value={campusStageFilter} onValueChange={setCampusStageFilter}>
                <SelectTrigger className="h-9 w-48 bg-background text-sm">
                  <SelectValue placeholder={t('schedule.filterByGrade')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t('schedule.allLevels')}</SelectItem>
                  {STAGES.map((stage) => (
                    <SelectItem key={stage} value={stage}>
                      {stageLabel(stage, language)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          ) : null}

          {view !== 'workload' ? (
            <Select value={sessionFilter} onValueChange={setSessionFilter}>
              <SelectTrigger
                className="h-9 w-48 bg-background text-sm"
                aria-label={t('attendance.session')}
              >
                <Clock className="size-3.5 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('sessions.all')}</SelectItem>
                {school?.attendanceSessions.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {language === 'km' ? item.nameKm : item.nameEn} · {item.startTime}–
                    {item.endTime}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
      </div>

      {mismatchedLessons.length ? (
        <div
          role="status"
          className="no-print rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm"
        >
          <p className="font-medium">
            {t('schedule.subjectMismatch', {
              count: mismatchedLessons.length,
              subjects: mismatchedSubjects,
            })}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{t('schedule.subjectMismatchHint')}</p>
        </div>
      ) : null}
      {/* ───────────── Overview: class ───────────── */}
      {view === 'class' && activeClass ? (
        <Card className="no-print shadow-none">
          <CardContent className="grid gap-0 p-0 lg:grid-cols-[1.2fr_2fr_0.9fr] lg:divide-x">
            <div className="space-y-2 p-4">
              <SectionLabel>{t('classes.title')}</SectionLabel>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight">
                  {gradeLabel(activeClass.gradeNumber, language)} · {activeClass.label}
                </h2>
                {activeClass.room ? (
                  <Badge variant="outline" className="text-[11px]">
                    {t('classes.room')}: {activeClass.room}
                  </Badge>
                ) : null}
              </div>
              {classHomeroomTeacher ? (
                <button
                  type="button"
                  onClick={() => goTeacher(classHomeroomTeacher.id)}
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-primary"
                >
                  <Star className="size-3.5 fill-amber-500 text-amber-500" />
                  <span>{t('schedule.homeroomFor')}:</span>
                  <span className="font-medium text-foreground">
                    {classHomeroomTeacher.khmerName}
                  </span>
                </button>
              ) : null}
            </div>

            <div className="space-y-2 border-t p-4 lg:border-t-0">
              <SectionLabel>
                {t('schedule.assignedTeachers')} · {classTeachers.length}
              </SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {classTeachers.length > 0 ? (
                  classTeachers.map(({ teacher, subjectNames, periodsCount }) => (
                    <button
                      key={teacher.id}
                      type="button"
                      onClick={() => goTeacher(teacher.id)}
                      className="group inline-flex items-center gap-1.5 rounded-full border bg-background py-1 pl-1 pr-2.5 text-xs transition-colors hover:border-primary/50 hover:bg-primary/5"
                      title={subjectNames.join(', ')}
                    >
                      <Avatar name={teacher.khmerName} className="size-5 text-[10px]" />
                      <span className="font-medium group-hover:text-primary">
                        {teacher.khmerName}
                      </span>
                      {subjectNames.length > 0 ? (
                        <span className="max-w-32 truncate text-[10px] text-muted-foreground">
                          {subjectNames.join(', ')}
                        </span>
                      ) : null}
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {periodsCount}h
                      </span>
                    </button>
                  ))
                ) : (
                  <span className="text-xs italic text-muted-foreground">{t('common.none')}</span>
                )}
              </div>
            </div>

            <div className="space-y-2 border-t p-4 lg:border-t-0">
              <SectionLabel>{t('schedule.fillRatio')}</SectionLabel>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-semibold tabular-nums">{classFillPercent}%</span>
                <span className="text-[11px] text-muted-foreground">
                  {classScheduledCount} / {totalPossiblePeriods} {t('schedule.periods')}
                </span>
              </div>
              <Progress
                value={classFillPercent}
                className="h-1.5"
                indicatorClassName={
                  classFillPercent >= 80
                    ? 'bg-emerald-500'
                    : classFillPercent >= 50
                      ? 'bg-amber-500'
                      : 'bg-primary'
                }
              />
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* ───────────── Overview: teacher ───────────── */}
      {view === 'teacher' && activeTeacher ? (
        <Card className="no-print shadow-none">
          <CardContent className="grid gap-0 p-0 lg:grid-cols-[1.2fr_2fr_0.9fr] lg:divide-x">
            <div className="space-y-2 p-4">
              <div className="flex items-center gap-3">
                <Avatar name={activeTeacher.khmerName} className="size-11 text-base" />
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold tracking-tight">
                    {activeTeacher.khmerName}
                  </h2>
                  <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                    <span>{activeTeacher.teacherCode}</span>
                    {activeTeacher.englishName ? <span>· {activeTeacher.englishName}</span> : null}
                    {activeTeacher.phone ? (
                      <span className="inline-flex items-center gap-0.5">
                        · <Phone className="size-3" /> {activeTeacher.phone}
                      </span>
                    ) : null}
                  </p>
                </div>
              </div>
              {teacherBelongingClasses.some((c) => c.isHomeroom) ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <Star className="size-3.5 fill-amber-500 text-amber-500" />
                  <span>{t('schedule.homeroomFor')}:</span>
                  {teacherBelongingClasses
                    .filter((c) => c.isHomeroom)
                    .map((c) => (
                      <button
                        key={c.class.id}
                        type="button"
                        onClick={() => goClass(c.class.id)}
                        className="font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {classLabel(c.class)}
                      </button>
                    ))}
                </div>
              ) : null}
            </div>

            <div className="space-y-2 border-t p-4 lg:border-t-0">
              <SectionLabel>
                {t('schedule.classesBelongingToTeacher')} · {teacherBelongingClasses.length}
              </SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {teacherBelongingClasses.length > 0 ? (
                  teacherBelongingClasses.map(
                    ({ class: cls, hours, subjects: clsSubjects, isHomeroom }) => (
                      <div
                        key={cls.id}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border py-1 pl-2.5 pr-1.5 text-xs transition-colors',
                          teacherClassFilter === cls.id
                            ? 'border-primary bg-primary/10'
                            : 'bg-background hover:border-primary/50',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setTeacherClassFilter(teacherClassFilter === cls.id ? 'ALL' : cls.id)
                          }
                          className="inline-flex items-center gap-1 font-medium hover:text-primary"
                          title={clsSubjects
                            .map((s) => (language === 'km' ? s.nameKm : s.nameEn))
                            .join(', ')}
                        >
                          {classLabel(cls)}
                          {isHomeroom ? (
                            <Star className="size-3 fill-amber-500 text-amber-500" />
                          ) : null}
                          <span className="text-[10px] text-muted-foreground">{hours}h</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => goClass(cls.id)}
                          className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                          aria-label="Go to class timetable"
                        >
                          <Eye className="size-3" />
                        </button>
                      </div>
                    ),
                  )
                ) : (
                  <span className="text-xs italic text-muted-foreground">{t('common.none')}</span>
                )}
              </div>
            </div>

            <div className="space-y-2 border-t p-4 lg:border-t-0">
              <SectionLabel>{t('schedule.totalScheduledPeriods')}</SectionLabel>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-semibold tabular-nums">{teacherWeeklyHours}</span>
                <span className="text-[11px] text-muted-foreground">
                  h · {teacherFreePeriods} {t('schedule.freePeriods')}
                </span>
              </div>
              <Progress
                value={Math.min(100, Math.round((teacherWeeklyHours / WEEKLY_CAPACITY) * 100))}
                className="h-1.5"
                indicatorClassName={loadColor(teacherWeeklyHours)}
              />
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* ───────────── Main content ───────────── */}
      <div className="no-print">
        {periods.length === 0 ? (
          <EmptyState title={t('schedule.noPeriods')} />
        ) : view === 'campus' ? (
          /* ═════════════ CAMPUS GRID ═════════════ */
          <div className="overflow-hidden rounded-2xl border bg-card">
            <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Badge variant="default" className="text-[11px]">
                  {t(weekdayKey(campusDay))}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {campusClasses.length} {t('classes.title')} · {teachablePeriods.length}{' '}
                  {t('schedule.periods')}
                </span>
              </div>
              <span className="hidden text-[11px] text-muted-foreground sm:block">
                {t('sessions.hint')}
              </span>
            </div>
            <div className="max-h-[70vh] overflow-auto scrollbar-thin">
              <table className="w-full min-w-[960px] border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th className={cn(thClass, 'sticky left-0 z-20 w-44 text-left')}>
                      {t('classes.title')}
                    </th>
                    {periods.map((period) => (
                      <th
                        key={period.id}
                        className={cn(thClass, 'text-center', period.isBreak && 'w-14')}
                      >
                        <p className="text-[11px] font-semibold normal-case tracking-normal text-foreground">
                          {language === 'km' ? period.labelKm : period.labelEn}
                        </p>
                        <p className="text-[10px] font-normal normal-case tracking-normal tabular-nums">
                          {period.startTime}–{period.endTime}
                        </p>
                        <p className="text-[9px] font-normal normal-case tracking-normal opacity-70">
                          {sessionLabel(period)}
                        </p>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {STAGES.map((stage) => {
                    const stageClasses = campusClasses.filter(
                      (c) => getEducationStage(c.gradeNumber) === stage,
                    );
                    if (stageClasses.length === 0) return null;

                    return (
                      <React.Fragment key={stage}>
                        <tr>
                          <td
                            colSpan={periods.length + 1}
                            className="sticky left-0 bg-muted/30 px-4 py-1.5 text-[11px] font-semibold tracking-wide text-primary"
                          >
                            {stageLabel(stage, language)}
                          </td>
                        </tr>

                        {stageClasses.map((cls) => (
                          <tr key={cls.id} className="group/row">
                            <td className="sticky left-0 z-10 border-b border-border/50 bg-card px-3 py-1.5 group-hover/row:bg-muted/30">
                              <div className="flex items-center justify-between gap-1">
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold">
                                    {classLabel(cls)}
                                  </p>
                                  <p className="truncate text-[10px] text-muted-foreground">
                                    {cls.room
                                      ? `${t('classes.room')} ${cls.room}`
                                      : gradeLabel(cls.gradeNumber, language)}
                                  </p>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => goClass(cls.id)}
                                  title="View class timetable"
                                >
                                  <Eye className="size-3 text-muted-foreground" />
                                </Button>
                              </div>
                            </td>

                            {periods.map((period) => {
                              if (period.isBreak) {
                                return (
                                  <td
                                    key={`${cls.id}-${period.id}`}
                                    className="border-b border-border/50 bg-muted/20 text-center"
                                  >
                                    <Coffee className="mx-auto size-3.5 text-muted-foreground/50" />
                                  </td>
                                );
                              }

                              const entry = entries.find(
                                (e) =>
                                  e.academicYearId === year.id &&
                                  e.dayOfWeek === campusDay &&
                                  entryCoversPeriod(e, period.id, school?.periods ?? []) &&
                                  e.classId === cls.id &&
                                  !e.deleted,
                              );
                              const tch = entry?.teacherId
                                ? teachers.find((t) => t.id === entry.teacherId)
                                : null;
                              const sub = entry?.subjectId
                                ? subjects.find((s) => s.id === entry.subjectId)
                                : null;
                              const hasConflict = entry?.teacherId
                                ? entries.some(
                                    (other) =>
                                      other.academicYearId === year.id &&
                                      other.dayOfWeek === campusDay &&
                                      entryCoversPeriod(other, period.id, school?.periods ?? []) &&
                                      other.teacherId === entry.teacherId &&
                                      other.classId !== cls.id &&
                                      !other.deleted,
                                  )
                                : false;

                              return (
                                <td
                                  key={`${cls.id}-${period.id}`}
                                  className="border-b border-border/50 p-1 align-middle"
                                >
                                  {entry ? (
                                    <LessonTile
                                      compact
                                      title={
                                        sub ? (language === 'km' ? sub.nameKm : sub.nameEn) : '—'
                                      }
                                      subtitle={`${tch ? tch.khmerName : '—'}${
                                        entry.room && entry.room !== cls.room
                                          ? ` · ${entry.room}`
                                          : ''
                                      }`}
                                      colorClass={subjectColor(entry.subjectId ?? entry.id)}
                                      conflict={hasConflict}
                                      onClick={() =>
                                        can('SCHEDULE_UPDATE') &&
                                        setEditor({
                                          day: campusDay,
                                          periodId: entry.periodId,
                                          classId: cls.id,
                                          entry,
                                        })
                                      }
                                    />
                                  ) : (
                                    <EmptyTile
                                      compact
                                      editable={can('SCHEDULE_CREATE')}
                                      onClick={() =>
                                        setEditor({
                                          day: campusDay,
                                          periodId: period.id,
                                          classId: cls.id,
                                        })
                                      }
                                    />
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : view === 'workload' ? (
          /* ═════════════ WORKLOAD ═════════════ */
          <div className="overflow-hidden rounded-2xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="w-60 text-[11px] uppercase tracking-wider">
                    {t('teachers.title')}
                  </TableHead>
                  <TableHead className="w-36 text-[11px] uppercase tracking-wider">
                    {t('schedule.homeroomFor')}
                  </TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider">
                    {t('schedule.classesBelongingToTeacher')}
                  </TableHead>
                  <TableHead className="w-52 text-[11px] uppercase tracking-wider">
                    {t('schedule.teacherWorkload')}
                  </TableHead>
                  <TableHead className="w-28" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {teachers.map((tch) => {
                  const tchEntries = entries.filter(
                    (e) => e.teacherId === tch.id && e.academicYearId === year.id && !e.deleted,
                  );
                  const periodsCount = Number(
                    (
                      tchEntries.reduce(
                        (sum, item) => sum + lessonMinutes(item, school?.periods ?? []),
                        0,
                      ) / 60
                    ).toFixed(1),
                  );

                  const classIdSet = new Set<string>();
                  teachingAssignments
                    .filter(
                      (a) => a.teacherId === tch.id && a.academicYearId === year.id && !a.deleted,
                    )
                    .forEach((a) => classIdSet.add(a.classId));
                  tchEntries.forEach((e) => classIdSet.add(e.classId));
                  const homeroomClass = classes.find(
                    (c) =>
                      c.homeroomTeacherId === tch.id ||
                      homeroomAssignments.some(
                        (h) =>
                          h.classId === c.id &&
                          h.teacherId === tch.id &&
                          h.academicYearId === year.id &&
                          !h.deleted,
                      ),
                  );
                  if (homeroomClass) classIdSet.add(homeroomClass.id);

                  const tchClasses = classes.filter((c) => classIdSet.has(c.id));
                  const workloadPct = Math.min(
                    100,
                    Math.round((periodsCount / WEEKLY_CAPACITY) * 100),
                  );

                  return (
                    <TableRow key={tch.id} className="group border-border/50">
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Avatar name={tch.khmerName} className="size-8 text-xs" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{tch.khmerName}</p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {tch.teacherCode}
                              {tch.englishName ? ` · ${tch.englishName}` : ''}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {homeroomClass ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium">
                            <Star className="size-3 fill-amber-500 text-amber-500" />
                            {classLabel(homeroomClass)}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {tchClasses.length > 0 ? (
                            tchClasses.map((c) => {
                              const cPeriods = tchEntries.filter((e) => e.classId === c.id).length;
                              return (
                                <span
                                  key={c.id}
                                  className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-1.5 py-0.5 text-[11px]"
                                >
                                  {classLabel(c)}
                                  <span className="text-muted-foreground">{cPeriods}h</span>
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-xs italic text-muted-foreground">
                              {t('common.none')}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1.5">
                          <div className="flex items-baseline justify-between text-[11px]">
                            <span className="font-semibold tabular-nums">
                              {periodsCount}
                              <span className="font-normal text-muted-foreground">
                                {' '}
                                / {WEEKLY_CAPACITY}h
                              </span>
                            </span>
                            <span className="tabular-nums text-muted-foreground">
                              {workloadPct}%
                            </span>
                          </div>
                          <Progress
                            value={workloadPct}
                            className="h-1.5"
                            indicatorClassName={loadColor(periodsCount)}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => goTeacher(tch.id)}
                          className="h-8 text-xs opacity-60 transition-opacity group-hover:opacity-100"
                        >
                          <Eye className="mr-1 size-3.5" />
                          {t('schedule.byTeacher')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          /* ═════════════ CLASS / TEACHER TIMETABLE ═════════════ */
          <div className="overflow-hidden rounded-2xl border bg-card">
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full min-w-[780px] border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th className={cn(thClass, 'w-32 text-left')}>{t('schedule.period')}</th>
                    {days.map((day) => (
                      <th
                        key={day}
                        aria-current={day === today ? 'date' : undefined}
                        className={cn(
                          thClass,
                          'text-center',
                          day === today && 'schedule-today-column',
                        )}
                      >
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5',
                            day === today && 'text-primary',
                          )}
                        >
                          {day === today ? (
                            <span className="size-1.5 rounded-full bg-primary" />
                          ) : null}
                          {t(weekdayKey(day))}
                          {day === today ? (
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold">
                              {t('common.today')}
                            </span>
                          ) : null}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periods.map((period) =>
                    period.isBreak ? (
                      <tr key={period.id}>
                        <td className="border-b border-border/50 bg-muted/20 px-3 py-1.5 align-middle">
                          <p className="text-[11px] font-medium text-muted-foreground">
                            {language === 'km' ? period.labelKm : period.labelEn}
                          </p>
                          <p className="text-[10px] tabular-nums text-muted-foreground/70">
                            {period.startTime}–{period.endTime}
                          </p>
                        </td>
                        {days.map((day) => (
                          <td
                            key={day}
                            className={cn(
                              'border-b border-border/50 bg-muted/20 py-1.5 text-center',
                              day === today && 'schedule-today-column',
                            )}
                          >
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                              <Coffee className="size-3.5" />
                              {t('schedule.break')}
                            </span>
                          </td>
                        ))}
                      </tr>
                    ) : (
                      <tr key={period.id}>
                        <td className="border-b border-border/50 px-3 py-2 align-middle">
                          <p className="text-xs font-semibold">
                            {language === 'km' ? period.labelKm : period.labelEn}
                          </p>
                          <p className="text-[10px] tabular-nums text-muted-foreground">
                            {period.startTime}–{period.endTime}
                          </p>
                          <p className="text-[10px] text-muted-foreground/70">
                            {sessionLabel(period)}
                          </p>
                        </td>
                        {days.map((day) => {
                          const entry = cellFor(day, period.id);
                          const subject = entry?.subjectId
                            ? subjects.find((item) => item.id === entry.subjectId)
                            : null;
                          const teacher = entry?.teacherId
                            ? teachers.find((item) => item.id === entry.teacherId)
                            : null;
                          const cls = entry
                            ? classes.find((item) => item.id === entry.classId)
                            : null;

                          return (
                            <td
                              key={`${day}-${period.id}`}
                              className={cn(
                                'border-b border-border/50 p-1 align-middle',
                                day === today && 'schedule-today-column',
                              )}
                            >
                              {entry ? (
                                <LessonTile
                                  title={
                                    subject
                                      ? language === 'km'
                                        ? subject.nameKm
                                        : subject.nameEn
                                      : t('schedule.empty')
                                  }
                                  subtitle={`${
                                    view === 'class'
                                      ? (teacher?.khmerName ?? '—')
                                      : cls
                                        ? classLabel(cls)
                                        : '—'
                                  }${entry.room ? ` · ${entry.room}` : ''}`}
                                  colorClass={subjectColor(entry.subjectId ?? entry.id)}
                                  onClick={() =>
                                    can('SCHEDULE_UPDATE') &&
                                    setEditor({
                                      day,
                                      periodId: entry.periodId,
                                      classId: entry.classId,
                                      teacherId: entry.teacherId ?? undefined,
                                      entry,
                                    })
                                  }
                                />
                              ) : (
                                <EmptyTile
                                  editable={can('SCHEDULE_CREATE')}
                                  onClick={() =>
                                    setEditor({
                                      day,
                                      periodId: period.id,
                                      classId: view === 'class' ? activeClassId : undefined,
                                      teacherId: view === 'teacher' ? activeTeacherId : undefined,
                                    })
                                  }
                                />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ───────────── Print sheet (print only) ───────────── */}
      <div className="print-only hidden p-0 print:block">
        {view === 'class' && activeClass ? (
          <ClassSchedulePrintSheet
            targetClass={activeClass}
            yearLabel={year.label}
            school={school}
            allPeriods={allPeriods}
            days={days}
            entries={entries.filter(
              (e) => e.academicYearId === year.id && e.classId === activeClass.id && !e.deleted,
            )}
            teachers={teachers}
            subjects={subjects}
            homeroomTeacher={classHomeroomTeacher}
          />
        ) : null}
      </div>

      {/* Dialogs */}
      <Dialog open={Boolean(editor)} onOpenChange={(open) => !open && setEditor(null)}>
        {editor ? (
          <LessonEditor
            day={editor.day}
            periodId={editor.periodId}
            entry={editor.entry}
            initialClassId={editor.classId || activeClassId}
            initialTeacherId={
              editor.teacherId || (view === 'teacher' ? activeTeacherId : undefined)
            }
            yearId={year.id}
            groupedClasses={groupedClasses}
            onClose={() => setEditor(null)}
          />
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(academicClass)}
        onOpenChange={(open) => !open && setAcademicClass(null)}
      >
        {academicClass ? (
          <ClassAcademicConfig classId={academicClass} onClose={() => setAcademicClass(null)} />
        ) : null}
      </Dialog>

      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        {configOpen ? <ScheduleConfig onClose={() => setConfigOpen(false)} /> : null}
      </Dialog>
    </div>
  );
}

/* ========================================================================= */
/*                          CLASS PRINT SHEET COMPONENT                      */
/* ========================================================================= */

function ClassSchedulePrintSheet({
  targetClass,
  yearLabel,
  school,
  allPeriods,
  days,
  entries,
  teachers,
  subjects,
  homeroomTeacher,
}: {
  targetClass: EntityOf<'classes'>;
  yearLabel: string;
  school: ReturnType<typeof useSchool>;
  allPeriods: SchedulePeriod[];
  days: number[];
  entries: EntityOf<'scheduleEntries'>[];
  teachers: EntityOf<'teachers'>[];
  subjects: EntityOf<'subjects'>[];
  homeroomTeacher: EntityOf<'teachers'> | null;
}) {
  const KHMER_DAYS: Record<number, string> = {
    1: 'ថ្ងៃចន្ទ',
    2: 'ថ្ងៃអង្គារ',
    3: 'ថ្ងៃពុធ',
    4: 'ថ្ងៃព្រហស្បតិ៍',
    5: 'ថ្ងៃសុក្រ',
    6: 'ថ្ងៃសៅរ៍',
    7: 'ថ្ងៃអាទិត្យ',
  };

  const sessions = school?.attendanceSessions ?? [];

  const getPeriodSession = (period: SchedulePeriod) =>
    sessions.find((s) => period.startTime >= s.startTime && period.endTime <= s.endTime);

  return (
    <div className="w-full space-y-4 font-sans text-black">
      <div className="flex items-center justify-between border-b-2 border-black pb-2.5">
        <div className="flex items-center gap-4">
          <img
            src="/school-crest.png"
            alt="School Crest"
            className="size-24 shrink-0 object-contain"
          />
          <div>
            <h1 className="font-khmer text-xl font-bold leading-snug text-black">
              {school?.nameKm || 'សាលា ដុនបូស្កូ ទឹកថ្លា'}
            </h1>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-700">
              {school?.nameEn || 'DON BOSCO SCHOOL TEUK THLA'}
            </h2>
          </div>
        </div>

        <div className="text-right text-xs">
          <div className="min-w-44 space-y-0.5 border border-black bg-transparent p-2 text-left">
            <p className="font-khmer text-sm font-bold text-black">
              {gradeLabel(targetClass.gradeNumber, 'km')} · {targetClass.label}
            </p>
            {targetClass.room ? (
              <p className="font-khmer text-[11px] text-gray-800">
                បន្ទប់សិក្សា: <span className="font-semibold text-black">{targetClass.room}</span>
              </p>
            ) : null}
            {homeroomTeacher ? (
              <p className="font-khmer text-[11px] text-gray-800">
                គ្រូប្រចាំថ្នាក់:{' '}
                <span className="font-semibold text-black">{homeroomTeacher.khmerName}</span>
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="my-3 text-center">
        <h3 className="font-khmer text-base font-bold tracking-wide text-black">
          កាលវិភាគប្រចាំថ្នាក់ · ឆ្នាំសិក្សា {yearLabel}
        </h3>
      </div>

      <table className="w-full border-collapse border border-black bg-transparent text-xs">
        <thead>
          <tr className="bg-transparent font-khmer">
            <th className="w-28 border border-black bg-transparent p-1.5 text-center text-[11px] font-bold text-black">
              ម៉ោងសិក្សា
            </th>
            {days.map((day) => (
              <th
                key={day}
                className="border border-black bg-transparent p-1.5 text-center text-[11px] font-bold text-black"
              >
                {KHMER_DAYS[day] || `ថ្ងៃ ${day}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-transparent">
          {allPeriods.map((period, index) => {
            const currentSession = getPeriodSession(period);
            const prevPeriod = index > 0 ? allPeriods[index - 1] : null;
            const prevSession = prevPeriod ? getPeriodSession(prevPeriod) : null;
            const isNewSession =
              currentSession && (!prevSession || prevSession.id !== currentSession.id);

            return (
              <React.Fragment key={period.id}>
                {isNewSession ? (
                  <tr className="border-y-2 border-black bg-transparent font-khmer">
                    <td
                      colSpan={days.length + 1}
                      className="bg-transparent px-2 py-1 text-center text-xs font-bold tracking-wide text-black"
                    >
                      {currentSession.nameKm} ({currentSession.startTime} – {currentSession.endTime}
                      )
                    </td>
                  </tr>
                ) : null}

                {period.isBreak ? (
                  <tr className="bg-transparent font-khmer">
                    <td className="whitespace-nowrap border border-black bg-transparent p-1 text-center font-bold text-black">
                      <span className="text-[10.5px]">{period.labelKm || 'ម៉ោងសម្រាក'}</span>
                      <span className="block font-mono text-[9px] font-normal text-gray-600">
                        {period.startTime} – {period.endTime}
                      </span>
                    </td>
                    <td
                      colSpan={days.length}
                      className="border border-black bg-transparent p-1 text-center text-[11px] font-bold tracking-wider text-black"
                    >
                      ម៉ោងសម្រាក (Break)
                    </td>
                  </tr>
                ) : (
                  <tr className="bg-transparent">
                    <td className="whitespace-nowrap border border-black bg-transparent p-1 text-center align-middle">
                      <p className="font-khmer text-[10.5px] font-bold leading-tight text-black">
                        {period.labelKm || `ម៉ោងទី ${index + 1}`}
                      </p>
                      <p className="font-mono text-[9px] text-gray-600">
                        {period.startTime} – {period.endTime}
                      </p>
                    </td>

                    {days.map((day) => {
                      const entry = entries.find(
                        (e) =>
                          e.dayOfWeek === day &&
                          entryCoversPeriod(e, period.id, school?.periods ?? []),
                      );
                      const sub = entry?.subjectId
                        ? subjects.find((s) => s.id === entry.subjectId)
                        : null;
                      const tch = entry?.teacherId
                        ? teachers.find((t) => t.id === entry.teacherId)
                        : null;

                      return (
                        <td
                          key={`${day}-${period.id}`}
                          className="border border-black bg-transparent p-1 text-center align-middle"
                        >
                          {entry ? (
                            <div className="space-y-0.5">
                              <p className="font-khmer text-[11px] font-bold leading-tight text-black">
                                {sub ? sub.nameKm : '—'}
                              </p>
                              <p className="font-khmer text-[9.5px] leading-none text-gray-700">
                                {tch ? tch.khmerName : '—'}
                                {entry.room && entry.room !== targetClass.room
                                  ? ` (${entry.room})`
                                  : ''}
                              </p>
                            </div>
                          ) : (
                            <span className="font-light text-gray-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>

      <div className="grid grid-cols-2 pt-6 font-khmer text-xs">
        <div className="space-y-1 text-center">
          <div className="h-9" />
          <p className="mt-1 text-sm font-bold text-black">គ្រូប្រចាំថ្នាក់</p>
          <p className="text-[10px] italic text-gray-500">(ហត្ថលេខា)</p>
          <div className="h-12" />
          <p className="font-bold text-black">
            {homeroomTeacher
              ? homeroomTeacher.khmerName
              : '.....................................................'}
          </p>
        </div>

        <div className="space-y-1 text-center">
          <p className="text-[11px] font-medium leading-relaxed text-gray-700">
            ថ្ងៃ................... ......រោច/កើត ខែ................. ឆ្នាំ............
            ............ស័ក ព.ស. ២៥......
          </p>
          <p className="text-[11px] font-medium text-gray-700">
            ត្រូវនឹងថ្ងៃទី........ ខែ................. ឆ្នាំ ២០២៦
          </p>
          <p className="mt-1 text-sm font-bold text-black">បានឃើញ និងឯកភាព</p>
          <p className="text-sm font-bold text-black">នាយកសាលា</p>
          <p className="text-[10px] italic text-gray-500">(ហត្ថលេខា និងត្រា)</p>
          <div className="h-12" />
          <p className="font-bold text-gray-400">
            .....................................................
          </p>
        </div>
      </div>
    </div>
  );
}

/* ========================================================================= */
/*                          SMART LESSON EDITOR                              */
/* ========================================================================= */

function LessonEditor({
  day,
  periodId,
  entry,
  initialClassId,
  initialTeacherId,
  yearId,
  groupedClasses,
  onClose,
}: {
  day: number;
  periodId: string;
  entry?: EntityOf<'scheduleEntries'>;
  initialClassId: string;
  initialTeacherId?: string;
  yearId: string;
  groupedClasses: Record<EducationStage, EntityOf<'classes'>[]>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith('km') ? 'km' : 'en';
  const school = useSchool();
  const classes = useClassesForYear(yearId);
  const subjects = useCollection('subjects');
  const teachers = useCollection('teachers');
  const entries = useCollection('scheduleEntries');
  const teachingAssignments = useCollection('teachingAssignments');

  const [selectedClassId, setSelectedClassId] = useState(entry?.classId ?? initialClassId);
  const [endPeriodId, setEndPeriodId] = useState(entry?.endPeriodId || periodId);
  const [subjectId, setSubjectId] = useState(entry?.subjectId ?? '');
  const [teacherId, setTeacherId] = useState(entry?.teacherId ?? initialTeacherId ?? '');

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId),
    [classes, selectedClassId],
  );

  const [room, setRoom] = useState(entry?.room || currentClass?.room || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const period = useMemo(
    () => school?.periods.find((p) => p.id === periodId),
    [school?.periods, periodId],
  );

  const handleClassChange = (newClassId: string) => {
    setSelectedClassId(newClassId);
    const newCls = classes.find((c) => c.id === newClassId);
    if (newCls && (!room || room === currentClass?.room)) {
      setRoom(newCls.room);
    }
  };

  const activeClassAssignments = useMemo(
    () =>
      teachingAssignments.filter(
        (a) => a.classId === selectedClassId && a.academicYearId === yearId && !a.deleted,
      ),
    [teachingAssignments, selectedClassId, yearId],
  );

  const activeTeacher = useMemo(
    () => teachers.find((t) => t.id === teacherId),
    [teachers, teacherId],
  );

  const subjectOptions = useMemo(() => {
    let availableSubjects = subjects.filter((s) => s.active !== false);

    availableSubjects = availableSubjects.filter(
      (subject) =>
        (!activeTeacher || teacherHasSubject(activeTeacher, subject.id)) &&
        (!currentClass || subject.gradeNumbers.includes(currentClass.gradeNumber)),
    );

    return [
      { value: '', label: t('common.none') },
      ...availableSubjects.map((sub) => ({
        value: sub.id,
        label: language === 'km' ? sub.nameKm : sub.nameEn,
        hint: sub.code,
      })),
    ];
  }, [subjects, activeTeacher, currentClass, language, t]);

  const availableTeacherOptions = useMemo(() => {
    const assignedTeacherIds = new Set(
      activeClassAssignments
        .filter((a) => !subjectId || a.subjectId === subjectId)
        .map((a) => a.teacherId),
    );

    const filtered = teachers.filter((tch) => {
      const isBusy = entries.some(
        (candidate) =>
          candidate.academicYearId === yearId &&
          candidate.dayOfWeek === day &&
          lessonSpansOverlap(candidate, { periodId, endPeriodId }, school?.periods ?? []) &&
          candidate.teacherId === tch.id &&
          candidate.id !== entry?.id &&
          candidate.classId !== selectedClassId &&
          !candidate.deleted,
      );
      if (isBusy) return false;

      if (subjectId) {
        const canTeach = teacherHasSubject(tch, subjectId);
        if (!canTeach) return false;
      }
      return true;
    });

    return [
      { value: '', label: t('common.none') },
      ...filtered.map((tch) => {
        const isAssigned = assignedTeacherIds.has(tch.id);
        const tag = isAssigned ? (language === 'km' ? ' (បានចាត់តាំង)' : ' (Assigned)') : '';
        return {
          value: tch.id,
          label: `${tch.khmerName} ${tch.englishName ? `(${tch.englishName})` : ''}${tag}`,
          hint: tch.teacherCode,
        };
      }),
    ];
  }, [
    teachers,
    activeClassAssignments,
    subjectId,
    entries,
    yearId,
    day,
    periodId,
    endPeriodId,
    school?.periods,
    entry?.id,
    selectedClassId,
    language,
    t,
  ]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      if (subjectId && !subjectOptions.some((option) => option.value === subjectId))
        throw new Error(t('schedule.teacherSubjectError'));
      if (teacherId && subjectId && !teacherHasSubject(activeTeacher, subjectId))
        throw new Error(t('schedule.teacherSubjectError'));
      if (teacherId) {
        const conflict = entries.find(
          (c) =>
            c.academicYearId === yearId &&
            c.dayOfWeek === day &&
            lessonSpansOverlap(c, { periodId, endPeriodId }, school?.periods ?? []) &&
            c.teacherId === teacherId &&
            c.id !== entry?.id &&
            c.classId !== selectedClassId &&
            !c.deleted,
        );
        if (conflict) {
          const conflictingClass = classes.find((c) => c.id === conflict.classId);
          throw new Error(
            `${t('schedule.conflictWarning')}: ${t('schedule.conflictDetail', {
              class: conflictingClass ? classLabel(conflictingClass) : 'Another Class',
            })}`,
          );
        }
      }

      const payload = {
        classId: selectedClassId,
        academicYearId: yearId,
        dayOfWeek: day,
        periodId,
        endPeriodId: endPeriodId === periodId ? null : endPeriodId,
        subjectId: subjectId || null,
        teacherId: teacherId || null,
        room,
        note: entry?.note ?? '',
      };

      if (entry) {
        await db.repos.scheduleEntries.update(entry.id, payload);
      } else {
        await db.repos.scheduleEntries.create(payload);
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
    if (!entry) return;
    setBusy(true);
    try {
      await getDb().repos.scheduleEntries.remove(entry.id);
      toast.success(t('common.savedLocally'));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Calendar className="size-5 text-primary" />
          <span>{entry ? t('schedule.editEntry') : t('schedule.addEntry')}</span>
        </DialogTitle>
      </DialogHeader>

      <div className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-2.5 text-xs">
        <div className="flex items-center gap-1.5 font-medium">
          <span className="font-semibold text-primary">{t(weekdayKey(day))}</span>
          <span className="text-muted-foreground">·</span>
          <span>{period ? (language === 'km' ? period.labelKm : period.labelEn) : periodId}</span>
        </div>
        {period ? (
          <span className="inline-flex items-center gap-1 tabular-nums text-muted-foreground">
            <Clock className="size-3" />
            {period.startTime} – {period.endTime}
          </span>
        ) : null}
      </div>

      {teacherId && subjectId && !teacherHasSubject(activeTeacher, subjectId) ? (
        <p
          role="alert"
          className="mt-3 rounded-lg bg-warning/10 p-3 text-xs text-warning-foreground"
        >
          {t('schedule.teacherSubjectError')}
        </p>
      ) : null}
      <FormGrid className="mt-2">
        <Field label={t('schedule.endsAfter')}>
          <Select value={endPeriodId} onValueChange={setEndPeriodId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(school?.periods ?? [])
                .filter((item) =>
                  scheduleSpan({ periodId, endPeriodId: item.id }, school?.periods ?? []),
                )
                .map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {language === 'km' ? item.labelKm : item.labelEn} · {period?.startTime}–
                    {item.endTime}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">{t('schedule.blockHint')}</p>
        </Field>
        <Field label={t('classes.title')}>
          <StageClassSelect
            value={selectedClassId}
            onChange={handleClassChange}
            groupedClasses={groupedClasses}
            language={language}
            placeholder={t('schedule.selectClass')}
          />
        </Field>

        <Field label={t('assignments.teacher')}>
          <Combobox
            options={availableTeacherOptions}
            value={teacherId}
            onChange={setTeacherId}
            placeholder={
              language === 'km'
                ? 'ជ្រើសរើសគ្រូ (បង្ហាញតែគ្រូទំនេរ)…'
                : 'Select Teacher (Available only)…'
            }
            searchPlaceholder={t('common.searchPlaceholder')}
          />
        </Field>

        <Field label={t('assignments.subject')}>
          <Combobox
            options={subjectOptions}
            value={subjectId}
            onChange={setSubjectId}
            placeholder={
              activeTeacher
                ? language === 'km'
                  ? `មុខវិជ្ជារបស់គ្រូ ${activeTeacher.khmerName}…`
                  : `Subjects for ${activeTeacher.khmerName}…`
                : t('common.select') || 'Select Subject…'
            }
            searchPlaceholder={t('common.searchPlaceholder')}
          />
        </Field>

        <Field label={t('classes.room')}>
          <Input
            value={room}
            onChange={(event) => setRoom(event.target.value)}
            placeholder={currentClass?.room || 'Room'}
          />
        </Field>
      </FormGrid>

      {error ? (
        <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}

      <DialogFooter className="mt-4">
        {entry ? (
          <Button
            variant="ghost"
            className="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={remove}
            disabled={busy}
          >
            <Trash2 className="size-4" />
            {t('common.delete')}
          </Button>
        ) : null}
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button onClick={save} loading={busy}>
          {t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/* ========================================================================= */
/*                       WEEKDAYS & PERIODS CONFIG                           */
/* ========================================================================= */

function ScheduleConfig({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const school = useSchool();
  const [days, setDays] = useState<number[]>(school?.schoolDays ?? [1, 2, 3, 4, 5, 6]);
  const [periods, setPeriods] = useState<SchedulePeriod[]>(school?.periods ?? []);
  const [sessions, setSessions] = useState(school?.attendanceSessions ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updatePeriod(index: number, patch: Partial<SchedulePeriod>) {
    setPeriods((current) =>
      current.map((period, i) => (i === index ? { ...period, ...patch } : period)),
    );
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const parsed = periods.map((period) =>
        schedulePeriod.parse({ ...period, id: period.id || uuid() }),
      );
      if (
        sessions.some(
          (item) => !item.nameKm.trim() || !item.nameEn.trim() || item.endTime <= item.startTime,
        )
      ) {
        throw new Error(t('sessions.invalid'));
      }
      if (
        sessions.some((item, index) =>
          sessions.some(
            (other, otherIndex) =>
              index !== otherIndex &&
              item.startTime < other.endTime &&
              other.startTime < item.endTime,
          ),
        )
      ) {
        throw new Error(t('sessions.overlap'));
      }
      await saveSchoolProfile({ schoolDays: days, periods: parsed, attendanceSessions: sessions });
      toast.success(t('settings.saved'));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent wide>
      <DialogHeader>
        <DialogTitle>{t('schedule.configTitle')}</DialogTitle>
      </DialogHeader>
      <p className="mb-3 text-sm text-muted-foreground">{t('schedule.configHint')}</p>

      <div className="space-y-2">
        <SectionLabel>{t('schedule.schoolDays')}</SectionLabel>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5, 6, 7].map((day) => (
            <label
              key={day}
              className={cn(
                'flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm transition-colors',
                days.includes(day) ? 'border-primary/40 bg-primary/5' : 'hover:bg-muted/50',
              )}
            >
              <Checkbox
                checked={days.includes(day)}
                onCheckedChange={(checked) =>
                  setDays(checked ? [...days, day].sort() : days.filter((value) => value !== day))
                }
              />
              {t(weekdayKey(day))}
            </label>
          ))}
        </div>
      </div>

      <section className="mt-5 space-y-3 rounded-xl border p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t('attendance.session')}</h3>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setSessions((items) => [
                ...items,
                {
                  id: uuid(),
                  nameKm: 'វេនល្ងាច',
                  nameEn: 'Evening',
                  startTime: '17:00',
                  endTime: '20:00',
                },
              ])
            }
          >
            <Plus className="size-4" />
            {t('sessions.add')}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t('sessions.hint')}</p>
        {sessions.map((item, index) => {
          const change = (patch: Partial<typeof item>) =>
            setSessions((items) =>
              items.map((value, i) => (i === index ? { ...value, ...patch } : value)),
            );
          return (
            <div key={item.id} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="text-xs">
                {t('academics.nameKm')}
                <Input value={item.nameKm} onChange={(e) => change({ nameKm: e.target.value })} />
              </label>
              <label className="text-xs">
                {t('academics.nameEn')}
                <Input value={item.nameEn} onChange={(e) => change({ nameEn: e.target.value })} />
              </label>
              <label className="text-xs">
                {t('sessions.start')}
                <Input
                  type="time"
                  value={item.startTime}
                  onChange={(e) => change({ startTime: e.target.value })}
                />
              </label>
              <label className="text-xs">
                {t('sessions.end')}
                <Input
                  type="time"
                  value={item.endTime}
                  onChange={(e) => change({ endTime: e.target.value })}
                />
              </label>
            </div>
          );
        })}
      </section>

      <div className="mt-5 space-y-2">
        <div className="flex items-center justify-between">
          <SectionLabel>{t('settings.periods')}</SectionLabel>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setPeriods([
                ...periods,
                {
                  id: uuid(),
                  labelKm: `ម៉ោងទី${periods.length + 1}`,
                  labelEn: `Period ${periods.length + 1}`,
                  startTime: '07:00',
                  endTime: '07:50',
                  isBreak: false,
                },
              ])
            }
          >
            <Plus className="size-3.5" />
            {t('schedule.addPeriod')}
          </Button>
        </div>
        <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl border p-1.5 pr-1.5">
          {periods.map((period, index) => (
            <div key={period.id} className="grid grid-cols-12 items-center gap-1">
              <Input
                className="col-span-3 h-8"
                value={period.labelEn}
                onChange={(e) => updatePeriod(index, { labelEn: e.target.value })}
                aria-label={t('schedule.periodLabelEn')}
              />
              <Input
                className="col-span-2 h-8"
                value={period.labelKm}
                onChange={(e) => updatePeriod(index, { labelKm: e.target.value })}
                aria-label={t('schedule.periodLabelKm')}
              />
              <Input
                className="col-span-2 h-8"
                type="time"
                value={period.startTime}
                onChange={(e) => updatePeriod(index, { startTime: e.target.value })}
              />
              <Input
                className="col-span-2 h-8"
                type="time"
                value={period.endTime}
                onChange={(e) => updatePeriod(index, { endTime: e.target.value })}
              />
              <label
                className="col-span-1 flex items-center gap-1 text-xs"
                title={t('schedule.break')}
              >
                <Checkbox
                  checked={period.isBreak}
                  onCheckedChange={(checked) => updatePeriod(index, { isBreak: checked === true })}
                />
                <span className="truncate">{t('schedule.break')}</span>
              </label>
              <div className="col-span-1 flex justify-end">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setPeriods(periods.filter((_, i) => i !== index))}
                  aria-label={t('common.delete')}
                >
                  <Trash2 className="size-3.5 text-destructive" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {error ? (
        <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button onClick={save} loading={busy} disabled={days.length === 0 || periods.length === 0}>
          {t('common.save')}
        </Button>
      </DialogFooter>
      <p className="mt-2 text-[11px] text-muted-foreground">{nowIso()}</p>
    </DialogContent>
  );
}
