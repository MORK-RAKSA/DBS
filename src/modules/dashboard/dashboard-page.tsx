import { scheduleSpan } from '@/lib/schedule-span';
import { gradeLabel } from '@/lib/school-labels';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  CloudOff,
  FileBarChart,
  GraduationCap,
  RefreshCw,
  TriangleAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EmptyState } from '@/components/feedback/empty-state';
import { Panel } from './dashboard-widgets';
import { summarizeRegister } from './dashboard-data';
import {
  useClassesForYear,
  useCollection,
  useSelectedAcademicYear,
  useTeacherScope,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { useAppStore } from '@/stores/app-store';
import { cambodiaToday, formatDate, formatDateTime, isoWeekday } from '@/lib/date';
import { syncNow } from '@/services/runtime';
import { cn } from '@/lib/utils';

const chartTooltip = {
  background: 'var(--popover)',
  color: 'var(--popover-foreground)',
  border: '1px solid var(--border)',
  borderRadius: 12,
  fontSize: 12,
};

function Metric({
  label,
  value,
  hint,
  icon,
  tone = 'blue',
}: {
  label: string;
  value: string;
  hint: string;
  icon: ReactNode;
  tone?: 'blue' | 'green' | 'orange' | 'slate';
}) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span
          className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', {
            'bg-primary/10 text-primary': tone === 'blue',
            'bg-success/10 text-success': tone === 'green',
            'bg-orange/10 text-orange': tone === 'orange',
            'bg-muted text-muted-foreground': tone === 'slate',
          })}
        >
          {icon}
        </span>
      </div>
      <p className="mt-3 text-4xl font-semibold tabular-nums tracking-tight">{value}</p>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{hint}</p>
    </div>
  );
}

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const tr = (key: string, values?: Record<string, string | number>) =>
    t(`dashboardV2.${key}`, values);
  const language = i18n.language.startsWith('km') ? 'km' : 'en';
  const number = new Intl.NumberFormat(language === 'km' ? 'km-KH' : 'en-GB');
  const fmt = (value: number) => number.format(value);
  const { actor, can, canAny } = usePermissions();
  const year = useSelectedAcademicYear();
  const school = useAppStore((state) => state.school);
  const online = useAppStore((state) => state.online);
  const syncing = useAppStore((state) => state.syncing);
  const syncState = useAppStore((state) => state.syncState);
  const driveKind = useAppStore((state) => state.driveKind);
  const conflicts = useAppStore((state) => state.conflicts);
  const allClasses = useClassesForYear(year?.id);
  const enrollments = useCollection('studentEnrollments');
  const attendance = useCollection('attendance');
  const events = useCollection('calendarEvents');
  const leave = useCollection('leaveRequests');
  const schedule = useCollection('scheduleEntries');
  const subjects = useCollection('subjects');
  const today = cambodiaToday();
  const [date, setDate] = useState(today);
  const { isTeacher, teacher, assignedClassIds } = useTeacherScope(date);
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [sessionFilter, setSessionFilter] = useState('');
  const sessions = school?.attendanceSessions ?? [];
  const sessionId = sessions.some((item) => item.id === sessionFilter)
    ? sessionFilter
    : (sessions[0]?.id ?? 'morning');
  const classes = useMemo(
    () =>
      allClasses.filter(
        (item) => item.status === 'ACTIVE' && (!assignedClassIds || assignedClassIds.has(item.id)),
      ),
    [allClasses, assignedClassIds],
  );
  const grades = [...new Set(classes.map((item) => item.gradeNumber))].sort((a, b) => a - b);
  const grade = grades.includes(Number(gradeFilter)) && gradeFilter !== 'ALL' ? gradeFilter : 'ALL';
  const gradeClasses = classes.filter(
    (item) => grade === 'ALL' || item.gradeNumber === Number(grade),
  );
  const selectedClass = gradeClasses.some((item) => item.id === classFilter)
    ? classFilter
    : actor?.role === 'ADMIN' || isTeacher
      ? 'ALL'
      : (gradeClasses[0]?.id ?? 'NONE');
  const scope = useMemo(
    () =>
      classes.filter(
        (item) =>
          (grade === 'ALL' || item.gradeNumber === Number(grade)) &&
          (selectedClass === 'ALL' || item.id === selectedClass),
      ),
    [classes, grade, selectedClass],
  );
  const input = useMemo(
    () => ({
      yearId: year?.id ?? '',
      sessionId,
      classes: scope,
      enrollments,
      attendance,
      school,
      events,
    }),
    [year?.id, sessionId, scope, enrollments, attendance, school, events],
  );
  const summary = useMemo(() => summarizeRegister({ ...input, date }), [input, date]);
  const states = [
    { key: 'onTime', value: summary.present, color: 'var(--success)' },
    { key: 'late', value: summary.late, color: 'var(--info)' },
    { key: 'absent', value: summary.absent, color: 'var(--destructive)' },
    { key: 'sick', value: summary.sick, color: 'var(--warning)' },
    { key: 'excused', value: summary.excused, color: 'var(--primary)' },
    { key: 'missing', value: summary.missing, color: 'var(--border)' },
  ].map((item) => ({ ...item, name: tr(item.key) }));
  const incomplete = summary.classes.filter(
    (item) => item.schoolDay && item.total > 0 && !item.complete,
  );
  const scopedStudentIds = new Set(
    enrollments
      .filter(
        (item) =>
          item.academicYearId === year?.id &&
          item.classId &&
          scope.some((c) => c.id === item.classId),
      )
      .map((item) => item.studentId),
  );
  const pendingLeave = leave.filter(
    (item) => item.status === 'PENDING' && scopedStudentIds.has(item.studentId),
  ).length;
  const tasks = [
    ...(canAny(['ATTENDANCE_CREATE', 'ATTENDANCE_UPDATE']) && incomplete.length
      ? [
          {
            title: tr('registerTask'),
            hint: tr('registerTaskHint', { count: incomplete.length }),
            to: '/attendance',
            count: incomplete.length,
          },
        ]
      : []),
    ...(can('LEAVE_REQUEST_APPROVE') && pendingLeave
      ? [
          {
            title: tr('leaveTask'),
            hint: tr('leaveTaskHint', { count: pendingLeave }),
            to: '/leave',
            count: pendingLeave,
          },
        ]
      : []),
    ...(can('SYNC_MANAGE') && conflicts.length
      ? [
          {
            title: tr('conflictTask'),
            hint: tr('conflictTaskHint', { count: conflicts.length }),
            to: '/sync',
            count: conflicts.length,
          },
        ]
      : []),
  ];
  const calendar = events
    .filter(
      (event) =>
        event.endDate >= date &&
        ((!event.classIds.length && !event.gradeNumbers.length) ||
          scope.some(
            (item) =>
              event.classIds.includes(item.id) || event.gradeNumbers.includes(item.gradeNumber),
          )),
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 4);
  const lessons = schedule
    .filter(
      (item) =>
        item.academicYearId === year?.id &&
        scope.some((c) => c.id === item.classId) &&
        item.dayOfWeek === isoWeekday(date) &&
        summary.classes.some((row) => row.schoolClass.id === item.classId && row.schoolDay) &&
        (!isTeacher || item.teacherId === teacher?.id),
    )
    .sort((a, b) =>
      (school?.periods.find((p) => p.id === a.periodId)?.startTime ?? '').localeCompare(
        school?.periods.find((p) => p.id === b.periodId)?.startTime ?? '',
      ),
    );
  const registerUrl = (
    classId = selectedClass === 'ALL'
      ? (incomplete[0]?.schoolClass.id ?? scope[0]?.id ?? '')
      : selectedClass,
  ) => `/attendance?${new URLSearchParams({ date, session: sessionId, class: classId })}`;
  const classLabel = (item: { gradeNumber: number; label: string }) =>
    `${gradeLabel(item.gradeNumber)} · ${item.label}`;
  const canAttendance = can('ATTENDANCE_VIEW');
  const title = tr(
    isTeacher ? 'teacherTitle' : actor?.role === 'ADMIN' ? 'adminTitle' : 'staffTitle',
  );

  if (!year)
    return (
      <EmptyState
        icon={<GraduationCap className="size-6" />}
        title={title}
        description={tr('noYear')}
        action={
          can('ACADEMIC_YEAR_MANAGE') ? (
            <Button asChild>
              <Link to="/academic-years">{t('years.add')}</Link>
            </Button>
          ) : undefined
        }
      />
    );

  return (
    <div className="space-y-6 pb-6">
      <header className="flex flex-col justify-between gap-4 2xl:flex-row 2xl:items-start">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="outline">{actor?.role ? t(`roles.${actor.role}`) : ''}</Badge>
            <span className="text-xs text-muted-foreground">
              {year.label} ·{' '}
              {tr(isTeacher ? 'teacherScope' : actor?.role === 'ADMIN' ? 'schoolWide' : 'class')}
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {tr('welcome', { name: actor?.displayName ?? '' })}.{' '}
            {tr(isTeacher ? 'teacherHint' : actor?.role === 'ADMIN' ? 'adminHint' : 'staffHint')}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canAny(['ATTENDANCE_CREATE', 'ATTENDANCE_UPDATE']) ? (
            <Button asChild>
              <Link to={registerUrl()}>
                <ClipboardCheck className="size-4" />
                {tr('markAttendance')}
              </Link>
            </Button>
          ) : canAttendance ? (
            <Button asChild>
              <Link to={registerUrl()}>
                <ClipboardCheck className="size-4" />
                {tr('viewAttendance')}
              </Link>
            </Button>
          ) : null}
          {can('STUDENT_CREATE') && !isTeacher ? (
            <Button variant="outline" asChild>
              <Link to="/students/new">
                <UserPlus className="size-4" />
                {tr('addStudent')}
              </Link>
            </Button>
          ) : null}
          {can(isTeacher ? 'SCHEDULE_VIEW' : 'REPORT_VIEW') ? (
            <Button variant="outline" asChild>
              <Link to={isTeacher ? '/schedules' : '/reports'}>
                {isTeacher ? <BookOpen className="size-4" /> : <FileBarChart className="size-4" />}
                {tr(isTeacher ? 'schedule' : 'reports')}
              </Link>
            </Button>
          ) : null}
        </div>
      </header>

      <section
        className="rounded-2xl border bg-card p-4 sm:p-5"
        aria-labelledby="dashboard-filters"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="dashboard-filters" className="text-sm font-semibold">
              {tr('scope')}
            </h2>
            {/* <p className="mt-1 text-xs text-muted-foreground">{tr('scopeHint')}</p> */}
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setDate(today);
              setGradeFilter('ALL');
              setClassFilter('ALL');
              setSessionFilter('');
            }}
          >
            {tr('reset')}
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1.5">
            <label htmlFor="dashboard-date" className="text-xs font-medium text-muted-foreground">
              {tr('date')}
            </label>
            <Input
              id="dashboard-date"
              type="date"
              max={today}
              value={date}
              onChange={(event) => {
                if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value) && event.target.value <= today)
                  setDate(event.target.value);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <label id="dashboard-grade" className="text-xs font-medium text-muted-foreground">
              {tr('grade')}
            </label>
            <Select
              value={grade}
              onValueChange={(value) => {
                setGradeFilter(value);
                setClassFilter('ALL');
              }}
            >
              <SelectTrigger aria-labelledby="dashboard-grade" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{tr('allGrades')}</SelectItem>
                {grades.map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {gradeLabel(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label id="dashboard-class" className="text-xs font-medium text-muted-foreground">
              {tr('class')}
            </label>
            <Select value={selectedClass} onValueChange={setClassFilter}>
              <SelectTrigger aria-labelledby="dashboard-class" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {actor?.role === 'ADMIN' || isTeacher ? (
                  <SelectItem value="ALL">{tr(isTeacher ? 'myClasses' : 'allClasses')}</SelectItem>
                ) : null}
                {gradeClasses.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {classLabel(item)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {canAttendance ? (
            <div className="space-y-1.5">
              <label id="dashboard-session" className="text-xs font-medium text-muted-foreground">
                {tr('session')}
              </label>
              <Select value={sessionId} onValueChange={setSessionFilter}>
                <SelectTrigger aria-labelledby="dashboard-session" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sessions.length ? (
                    sessions.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {language === 'km' ? item.nameKm : item.nameEn} · {item.startTime}–
                        {item.endTime}
                      </SelectItem>
                    ))
                  ) : (
                    <SelectItem value="morning">{t('attendance.morning')}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {formatDate(date, language)} · {tr('selectedScope', { count: scope.length })}
          {canAttendance ? ` · ${tr('registerNote')}` : ''}
        </p>
      </section>

      {isTeacher && classes.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="size-6" />}
          title={tr('noAssigned')}
          description={tr('noAssignedHint')}
        />
      ) : !canAny(['STUDENT_VIEW', 'ATTENDANCE_VIEW', 'SCHEDULE_VIEW', 'CALENDAR_VIEW']) ? (
        <EmptyState title={tr('noPermission')} />
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label={title}>
            {can('STUDENT_VIEW') ? (
              <Metric
                label={tr('roster')}
                value={fmt(summary.enrolled)}
                hint={tr('rosterHint')}
                icon={<Users className="size-4" />}
              />
            ) : null}
            {canAttendance ? (
              <>
                <Metric
                  label={tr('present')}
                  value={summary.expected ? fmt(summary.present + summary.late) : '—'}
                  hint={tr('presentHint')}
                  tone="green"
                  icon={<CheckCircle2 className="size-4" />}
                />
                <Metric
                  label={tr('away')}
                  value={
                    summary.expected ? fmt(summary.absent + summary.sick + summary.excused) : '—'
                  }
                  hint={tr('awayHint')}
                  tone="orange"
                  icon={<Users className="size-4" />}
                />
                <Metric
                  label={tr('missing')}
                  value={summary.expected ? fmt(summary.missing) : '—'}
                  hint={tr('missingHint')}
                  tone="slate"
                  icon={<ClipboardCheck className="size-4" />}
                />
              </>
            ) : null}
          </section>
          <section
            className="overflow-hidden rounded-2xl border bg-card"
            aria-labelledby="dashboard-attention"
          >
            <div className="flex items-center gap-3 border-b px-5 py-4">
              <span
                className={cn(
                  'flex size-9 items-center justify-center rounded-xl',
                  tasks.length ? 'bg-orange/10 text-orange' : 'bg-success/10 text-success',
                )}
              >
                {tasks.length ? (
                  <TriangleAlert className="size-4" />
                ) : (
                  <CheckCircle2 className="size-4" />
                )}
              </span>
              <div>
                <h2 id="dashboard-attention" className="text-sm font-semibold">
                  {tr('attention')}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">{tr('attentionHint')}</p>
              </div>
            </div>
            {tasks.length ? (
              <div className="grid divide-y lg:grid-cols-3 lg:divide-x lg:divide-y-0">
                {tasks.map((task) => (
                  <Link
                    key={task.to}
                    to={task.to === '/attendance' ? registerUrl() : task.to}
                    className="flex items-center gap-3 p-5 transition-colors hover:bg-muted/50"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-orange/10 text-sm font-semibold text-orange">
                      {fmt(task.count)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{task.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {task.hint}
                      </p>
                    </div>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                ))}
              </div>
            ) : (
              <div className="px-5 py-4">
                <p className="text-sm font-medium">{tr('caughtUp')}</p>
                <p className="mt-1 text-xs text-muted-foreground">{tr('caughtUpHint')}</p>
              </div>
            )}
          </section>
          {canAttendance && summary.expected === 0 ? (
            <div className="flex gap-3 rounded-xl border border-info/25 bg-info/5 p-4">
              <CalendarDays className="mt-0.5 size-5 shrink-0 text-info" />
              <div>
                <p className="text-sm font-medium">{tr('noSchool')}</p>
                <p className="mt-1 text-xs text-muted-foreground">{tr('noSchoolHint')}</p>
              </div>
            </div>
          ) : null}

          {canAttendance ? (
            <div className="grid gap-4 xl:grid-cols-3">
              <Panel
                title={tr('statusTitle')}
                subtitle={tr('statusHint')}
                className="xl:col-span-1"
              >
                {summary.expected ? (
                  <div
                    className="relative mx-auto h-48 w-full max-w-64"
                    role="img"
                    aria-label={states.map((item) => `${item.name}: ${item.value}`).join(', ')}
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={states.filter((item) => item.value > 0)}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={62}
                          outerRadius={84}
                          paddingAngle={2}
                          stroke="var(--card)"
                          isAnimationActive={false}
                        >
                          {states
                            .filter((item) => item.value > 0)
                            .map((item) => (
                              <Cell key={item.key} fill={item.color} />
                            ))}
                        </Pie>
                        <Tooltip
                          contentStyle={chartTooltip}
                          itemStyle={{ color: 'var(--foreground)' }}
                          labelStyle={{ color: 'var(--foreground)' }}
                          formatter={(value) => fmt(Number(value))}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-2xl font-semibold tabular-nums">
                        {`${fmt(Math.round((summary.recorded / summary.expected) * 100))}%`}
                      </span>
                      <span className="max-w-28 text-center text-[11px] text-muted-foreground">
                        {tr('recorded')}
                      </span>
                    </div>
                  </div>
                ) : null}
                <p className="mb-3 text-center text-xs text-muted-foreground">
                  {tr('coverage', {
                    recorded: fmt(summary.recorded),
                    expected: fmt(summary.expected),
                  })}
                </p>
                <ul className="space-y-2.5">
                  {states.map((item) => (
                    <li key={item.key} className="flex items-center gap-2 text-sm">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="flex-1 text-muted-foreground">{item.name}</span>
                      <span className="font-medium tabular-nums">{fmt(item.value)}</span>
                    </li>
                  ))}
                </ul>
              </Panel>

              <Panel
                title={tr('classesTitle')}
                subtitle={tr('classesHint')}
                className="xl:col-span-2"
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs text-muted-foreground">
                        {['className', 'students', 'progress', 'action'].map((key) => (
                          <th key={key} scope="col" className="px-3 pb-3 font-medium">
                            {tr(key)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {summary.classes.map((item) => (
                        <tr
                          key={item.schoolClass.id}
                          className="border-b border-border/50 last:border-0"
                        >
                          <th scope="row" className="px-3 py-4 font-medium">
                            {classLabel(item.schoolClass)}
                          </th>
                          <td className="px-3 py-4 tabular-nums">{fmt(item.total)}</td>
                          <td className="px-3 py-4">
                            <Badge
                              variant={
                                !item.schoolDay || !item.total
                                  ? 'muted'
                                  : item.complete
                                    ? 'success'
                                    : item.done
                                      ? 'info'
                                      : 'warning'
                              }
                            >
                              {tr(
                                !item.schoolDay
                                  ? 'notDue'
                                  : !item.total
                                    ? 'noStudents'
                                    : item.complete
                                      ? 'complete'
                                      : item.done
                                        ? 'inProgress'
                                        : 'notStarted',
                              )}
                            </Badge>
                            {item.schoolDay && item.total > 0 ? (
                              <p className="mt-1.5 text-xs text-muted-foreground">
                                {tr('classCoverage', {
                                  done: fmt(item.done),
                                  total: fmt(item.total),
                                })}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-4">
                            <Button variant="ghost" size="sm" asChild>
                              <Link to={registerUrl(item.schoolClass.id)}>
                                {tr('openRegister')}
                                <ArrowRight className="size-3.5" />
                              </Link>
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {scope.length === 0 ? (
                    <EmptyState title={tr('noClasses')} description={tr('noClassesHint')} />
                  ) : null}
                </div>
              </Panel>
            </div>
          ) : null}

          <div className="grid gap-4 xl:grid-cols-2">
            {isTeacher && can('SCHEDULE_VIEW') ? (
              <Panel
                title={tr('lessonsTitle')}
                subtitle={tr('lessonsHint', { date: formatDate(date, language) })}
                to="/schedules"
              >
                <div className="space-y-3">
                  {lessons.length ? (
                    lessons.map((lesson) => {
                      const period = school?.periods.find((item) => item.id === lesson.periodId);
                      const subject = subjects.find((item) => item.id === lesson.subjectId);
                      const schoolClass = scope.find((item) => item.id === lesson.classId);
                      return (
                        <div
                          key={lesson.id}
                          className="flex items-start gap-4 rounded-xl border p-4"
                        >
                          <div className="min-w-16 text-sm font-semibold tabular-nums">
                            {period?.startTime ?? '—'}
                            <p className="mt-1 text-xs font-normal text-muted-foreground">
                              {scheduleSpan(lesson, school?.periods ?? [])?.endTime ??
                                period?.endTime ??
                                ''}
                            </p>
                          </div>
                          <div>
                            <p className="text-sm font-medium">
                              {subject
                                ? language === 'km'
                                  ? subject.nameKm
                                  : subject.nameEn
                                : tr('notSet')}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {schoolClass ? classLabel(schoolClass) : ''} · {tr('room')}:{' '}
                              {lesson.room || schoolClass?.room || tr('notSet')}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <EmptyState icon={<BookOpen className="size-6" />} title={tr('noLessons')} />
                  )}
                </div>
              </Panel>
            ) : can('STUDENT_VIEW') ? (
              <Panel title={tr('enrollmentTitle')} subtitle={tr('enrollmentHint')}>
                <div className="max-h-96 overflow-y-auto">
                  {summary.classes.some((item) => item.total > 0) ? (
                    <div
                      style={{ height: Math.max(180, summary.classes.length * 44) }}
                      role="img"
                      aria-label={summary.classes
                        .map((item) => `${classLabel(item.schoolClass)}: ${item.total}`)
                        .join(', ')}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          layout="vertical"
                          data={summary.classes.map((item) => ({
                            name: classLabel(item.schoolClass),
                            students: item.total,
                          }))}
                          margin={{ left: 0, right: 24 }}
                          accessibilityLayer
                        >
                          <CartesianGrid
                            stroke="var(--border)"
                            strokeDasharray="3 4"
                            horizontal={false}
                          />
                          <XAxis
                            type="number"
                            allowDecimals={false}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                          />
                          <YAxis
                            type="category"
                            dataKey="name"
                            width={60}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                          />
                          <Tooltip
                            contentStyle={chartTooltip}
                            itemStyle={{ color: 'var(--foreground)' }}
                            labelStyle={{ color: 'var(--foreground)' }}
                            cursor={{ fill: 'var(--muted)' }}
                          />
                          <Bar
                            dataKey="students"
                            name={tr('students')}
                            fill="var(--primary)"
                            radius={[0, 5, 5, 0]}
                            barSize={20}
                            isAnimationActive={false}
                            label={{ position: 'right', fill: 'var(--foreground)', fontSize: 12 }}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <EmptyState icon={<Users className="size-6" />} title={tr('noStudents')} />
                  )}
                </div>
              </Panel>
            ) : null}
            {can('CALENDAR_VIEW') ? (
              <Panel title={tr('calendarTitle')} subtitle={tr('calendarHint')} to="/calendar">
                <div className="space-y-3">
                  {calendar.length ? (
                    calendar.map((event) => (
                      <Link
                        to="/calendar"
                        key={event.id}
                        className="flex items-start gap-3 rounded-xl border border-border/60 p-4 transition-colors hover:bg-muted/50"
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                          <CalendarDays className="size-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            {language === 'km' ? event.titleKm : event.titleEn || event.titleKm}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {formatDate(event.startDate, language)}
                            {event.endDate !== event.startDate
                              ? ` – ${formatDate(event.endDate, language)}`
                              : ''}
                          </p>
                        </div>
                      </Link>
                    ))
                  ) : (
                    <EmptyState icon={<CalendarDays className="size-6" />} title={tr('noEvents')} />
                  )}
                </div>
              </Panel>
            ) : null}
          </div>
        </>
      )}
      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-4 py-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          {online ? <Cloud className="size-4" /> : <CloudOff className="size-4" />}
          <span>{tr(!online ? 'offline' : driveKind === 'google' ? 'cloud' : 'local')}</span>
          {can('SYNC_VIEW') ? (
            <span>
              ·{' '}
              {syncState.lastSyncAt
                ? tr('lastSync', { time: formatDateTime(syncState.lastSyncAt, language) })
                : tr('neverSync')}
              {syncState.pendingCount
                ? ` · ${tr('pending', { count: syncState.pendingCount })}`
                : ''}
            </span>
          ) : null}
        </div>
        {can('SYNC_MANAGE') && driveKind === 'google' ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={!online}
            loading={syncing}
            onClick={() => {
              void syncNow().catch(() => toast.error(tr('syncFailed')));
            }}
          >
            <RefreshCw className="size-3.5" />
            {tr(syncing ? 'syncing' : 'syncNow')}
          </Button>
        ) : null}
      </footer>
    </div>
  );
}
