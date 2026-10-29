import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarOff, CheckCheck, ClipboardCheck, Pencil, Save, X } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Badge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/primitives';
import { EmptyState } from '@/components/feedback/empty-state';
import {
  useClassesForYear,
  useCollection,
  useSchool,
  useSelectedAcademicYear,
  useStudentRows,
  useTeacherScope,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import { cambodiaToday, formatDate, formatDateTime, isValidDateOnly } from '@/lib/date';
import { gradeLabel, classLabel } from '@/lib/school-labels';
import { isExpectedSchoolDay } from '@/services/db/rules';
import { ATTENDANCE_STATUS_LIST, ATTENDANCE_COLORS } from '@/lib/constants';
import { errorMessage, cn } from '@/lib/utils';
import type { AttendanceStatus, Attendance } from '@/types/domain';

interface RowState {
  status: AttendanceStatus | '';
  reason: string;
  authorizationDetails: string;
  note: string;
  existing?: Attendance;
}
export function AttendancePage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith('km') ? 'km' : 'en';
  const school = useSchool();
  const year = useSelectedAcademicYear();
  const classes = useClassesForYear(year?.id);
  const rows = useStudentRows(year?.id);
  const events = useCollection('calendarEvents');
  const attendance = useCollection('attendance');
  const { can, canAny } = usePermissions();
  const [params] = useSearchParams();
  const requestedClass = classes.find((item) => item.id === params.get('class'));
  const [date, setDate] = useState(() =>
    isValidDateOnly(params.get('date') ?? '') ? params.get('date')! : cambodiaToday(),
  );
  const [grade, setGrade] = useState(requestedClass ? String(requestedClass.gradeNumber) : '');
  const [classId, setClassId] = useState(requestedClass?.id ?? '');
  const [sessionId, setSessionId] = useState(params.get('session') ?? '');
  const [tab, setTab] = useState('details');
  const [draft, setDraft] = useState<{ key: string; rows: Record<string, RowState> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { assignedClassIds } = useTeacherScope(date);
  const available = classes.filter((item) => !assignedClassIds || assignedClassIds.has(item.id));
  const grades = [...new Set(available.map((item) => item.gradeNumber))].sort((a, b) => a - b);
  const gradeClasses = available.filter((item) => String(item.gradeNumber) === grade);
  const schoolClass = gradeClasses.find((item) => item.id === classId);
  const sessions = school?.attendanceSessions ?? [];
  const activeSessionId = sessions.some((item) => item.id === sessionId)
    ? sessionId
    : schoolClass?.attendanceSessionId || sessions[0]?.id || 'morning';
  const activeSession = sessions.find((item) => item.id === activeSessionId);
  const key = `${year?.id}:${date}:${schoolClass?.id}:${activeSessionId}`;
  const editing = draft?.key === key;
  const ready = Boolean(year && schoolClass && isValidDateOnly(date));
  const existing = useMemo(
    () =>
      attendance.filter(
        (item) =>
          ready &&
          item.academicYearId === year?.id &&
          item.classId === schoolClass?.id &&
          item.date === date &&
          item.sessionId === activeSessionId &&
          item.periodId === null,
      ),
    [attendance, ready, year?.id, schoolClass?.id, date, activeSessionId],
  );
  const classRows = rows.filter((row) => ready && row.enrollment?.classId === schoolClass?.id);
  const savedRows = Object.fromEntries(
    classRows.map((row) => {
      const record = existing
        .filter((item) => item.studentId === row.student.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      return [
        row.student.id,
        {
          status: record?.status ?? '',
          reason: record?.reason ?? '',
          authorizationDetails: record?.authorizationDetails ?? '',
          note: record?.note ?? '',
          existing: record,
        } satisfies RowState,
      ];
    }),
  );
  const state: Record<string, RowState> = editing ? draft.rows : savedRows;
  const recorded = existing.length;
  const expected = schoolClass
    ? isExpectedSchoolDay(date, school, events, {
        classIds: [schoolClass.id],
        gradeNumber: schoolClass.gradeNumber,
      })
    : false;
  const statusName = (status: AttendanceStatus | '') =>
    status
      ? t(`attendance.${status === 'EXCUSED_LEAVE' ? 'excused' : status.toLowerCase()}`)
      : t('dashboardV2.missing');
  const rowEditable = (row: RowState) =>
    Boolean(editing && (row.existing ? can('ATTENDANCE_UPDATE') : can('ATTENDANCE_CREATE')));
  const reasonRequired = (status: AttendanceStatus | '') =>
    ['ABSENT', 'SICK', 'EXCUSED_LEAVE'].includes(status) ||
    (status === 'LATE' && Boolean(school?.lateReasonRequired));
  function reset() {
    setDraft(null);
    setErrors({});
  }
  function update(id: string, patch: Partial<RowState>) {
    setDraft(
      (current) =>
        current && {
          ...current,
          rows: { ...current.rows, [id]: { ...current.rows[id]!, ...patch } },
        },
    );
    setErrors((current) => ({ ...current, [id]: '' }));
  }
  async function save() {
    if (!editing || !ready || !year || !schoolClass) return;
    const invalid: Record<string, string> = {};
    for (const [id, entry] of Object.entries(state)) {
      if (!rowEditable(entry) || !entry.status) continue;
      if (reasonRequired(entry.status) && entry.reason.trim().length < 2)
        invalid[id] = t('attendance.reasonRequired');
      if (entry.status === 'EXCUSED_LEAVE' && entry.authorizationDetails.trim().length < 2)
        invalid[id] = t('attendance.authorizationDetails');
    }
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      toast.error(t('validation.pleaseCheckFields'));
      return;
    }
    setBusy(true);
    const next = { ...state };
    try {
      const failed: Record<string, string> = {};
      for (const [id, entry] of Object.entries(state)) {
        if (!rowEditable(entry) || !entry.status) continue;
        const payload = {
          status: entry.status,
          reason: entry.reason,
          authorizationDetails: entry.authorizationDetails,
          note: entry.note,
        };
        if (
          entry.existing &&
          Object.entries(payload).every(
            ([field, value]) => entry.existing?.[field as keyof Attendance] === value,
          )
        )
          continue;
        try {
          const saved = entry.existing
            ? await getDb().repos.attendance.update(entry.existing.id, payload)
            : await getDb().repos.attendance.create({
                ...payload,
                studentId: id,
                classId: schoolClass.id,
                academicYearId: year.id,
                date,
                sessionId: activeSessionId,
                periodId: null,
              });
          next[id] = { ...entry, existing: saved };
        } catch (error) {
          failed[id] = errorMessage(error);
        }
      }
      if (Object.keys(failed).length) {
        setDraft({ key, rows: next });
        setErrors(failed);
        toast.error(Object.values(failed)[0]!);
      } else {
        reset();
        toast.success(t('attendance.saved'));
      }
    } finally {
      setBusy(false);
    }
  }
  if (!year) return <EmptyState title={t('years.noYears')} />;
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('attendance.title')}
        subtitle={`${t('attendance.detailsHint')} · ${year.label}`}
        actions={
          ready && canAny(['ATTENDANCE_CREATE', 'ATTENDANCE_UPDATE']) && tab === 'details' ? (
            editing ? (
              <>
                <Button variant="outline" onClick={reset} disabled={busy}>
                  <X className="size-4" />
                  {t('common.cancel')}
                </Button>
                <Button onClick={() => void save()} loading={busy} disabled={!expected}>
                  <Save className="size-4" />
                  {t('attendance.saveAttendance')}
                </Button>
              </>
            ) : (
              <Button
                onClick={() => {
                  setDraft({ key, rows: savedRows });
                  setErrors({});
                }}
                disabled={!expected}
              >
                <Pencil className="size-4" />
                {t('attendance.editRegister')}
              </Button>
            )
          ) : undefined
        }
      />
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label htmlFor="register-date" className="text-xs text-muted-foreground">
              {t('attendance.date')}
            </label>
            <Input
              id="register-date"
              type="date"
              value={date}
              max={cambodiaToday()}
              disabled={busy}
              onChange={(event) => {
                reset();
                setDate(event.target.value);
              }}
            />
          </div>
          <div>
            <label id="register-grade-label" className="text-xs text-muted-foreground">
              {t('dashboardV2.grade')}
            </label>
            <Select
              value={grades.includes(Number(grade)) && grade !== '' ? grade : ''}
              onValueChange={(value) => {
                reset();
                setGrade(value);
                setClassId('');
              }}
              disabled={busy}
            >
              <SelectTrigger aria-labelledby="register-grade-label">
                <SelectValue placeholder={t('attendance.selectGrade')} />
              </SelectTrigger>
              <SelectContent>
                {grades.map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {gradeLabel(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label id="register-class-label" className="text-xs text-muted-foreground">
              {t('attendance.classSelect')}
            </label>
            <Select
              value={schoolClass?.id ?? ''}
              disabled={grade === '' || busy}
              onValueChange={(value) => {
                reset();
                setClassId(value);
                setSessionId('');
              }}
            >
              <SelectTrigger aria-labelledby="register-class-label">
                <SelectValue placeholder={t('schedule.selectClass')} />
              </SelectTrigger>
              <SelectContent>
                {gradeClasses.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {classLabel(item)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label id="register-session-label" className="text-xs text-muted-foreground">
              {t('attendance.session')}
            </label>
            <Select
              value={activeSessionId}
              disabled={busy}
              onValueChange={(value) => {
                reset();
                setSessionId(value);
              }}
            >
              <SelectTrigger aria-labelledby="register-session-label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sessions.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {language === 'km' ? item.nameKm : item.nameEn} · {item.startTime}–
                    {item.endTime}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>
      <Tabs
        value={tab}
        onValueChange={(value) => {
          reset();
          setTab(value);
        }}
      >
        <TabsList>
          <TabsTrigger value="details">{t('attendance.details')}</TabsTrigger>
          <TabsTrigger value="history">{t('attendance.history')}</TabsTrigger>
        </TabsList>
        {!ready ? (
          <EmptyState
            icon={<ClipboardCheck className="size-6" />}
            title={t('attendance.chooseFilters')}
            description={t('attendance.chooseFiltersHint')}
          />
        ) : (
          <>
            <div className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/20 p-4">
              <div>
                <p className="text-sm font-semibold">
                  {classLabel(schoolClass!)} · {formatDate(date, language)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {activeSession
                    ? `${language === 'km' ? activeSession.nameKm : activeSession.nameEn} · ${activeSession.startTime}–${activeSession.endTime}`
                    : ''}
                </p>
              </div>
              <Badge variant="outline">
                {t('attendance.coverage', { done: recorded, total: classRows.length })}
              </Badge>
            </div>
            {!expected ? (
              <div className="mb-4 flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                <CalendarOff className="size-4 shrink-0" />
                {t('attendance.schoolClosed')}
              </div>
            ) : null}
            <TabsContent value="details">
              {editing && can('ATTENDANCE_CREATE') ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="mb-3"
                  onClick={() =>
                    setDraft(
                      (current) =>
                        current && {
                          ...current,
                          rows: Object.fromEntries(
                            Object.entries(current.rows).map(([id, row]) => [
                              id,
                              (row.existing ? can('ATTENDANCE_UPDATE') : can('ATTENDANCE_CREATE'))
                                ? {
                                    ...row,
                                    status: 'PRESENT',
                                    reason: '',
                                    authorizationDetails: '',
                                  }
                                : row,
                            ]),
                          ),
                        },
                    )
                  }
                >
                  <CheckCheck className="size-4" />
                  {t('attendance.bulkPresent')}
                </Button>
              ) : null}
              {Object.values(errors).some(Boolean) ? (
                <p role="alert" className="mb-3 text-sm text-destructive">
                  {t('validation.pleaseCheckFields')}
                </p>
              ) : null}
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('common.name')}</TableHead>
                        <TableHead>{t('attendance.status')}</TableHead>
                        <TableHead>{t('attendance.reason')}</TableHead>
                        <TableHead>{t('attendance.authorizationDetails')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {classRows.map(({ student }) => {
                        const entry = state[student.id]!;
                        const editable = rowEditable(entry);
                        return (
                          <TableRow key={student.id}>
                            <TableCell>
                              <p className="font-medium">
                                {language === 'km'
                                  ? student.khmerName
                                  : student.englishName || student.khmerName}
                              </p>
                              <p className="text-xs text-muted-foreground">{student.studentCode}</p>
                              {errors[student.id] ? (
                                <p className="mt-1 text-xs text-destructive">
                                  {errors[student.id]}
                                </p>
                              ) : null}
                            </TableCell>
                            <TableCell>
                              {editable ? (
                                <Select
                                  value={entry.status}
                                  onValueChange={(value) =>
                                    update(student.id, {
                                      status: value as AttendanceStatus,
                                      reason: value === 'PRESENT' ? '' : entry.reason,
                                      authorizationDetails:
                                        value === 'EXCUSED_LEAVE' ? entry.authorizationDetails : '',
                                    })
                                  }
                                >
                                  <SelectTrigger
                                    aria-label={`${t('attendance.status')}: ${student.khmerName}`}
                                    className="min-w-40"
                                  >
                                    <SelectValue placeholder={t('dashboardV2.missing')} />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {ATTENDANCE_STATUS_LIST.map((value) => (
                                      <SelectItem key={value} value={value}>
                                        {statusName(value)}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <span
                                  className={cn(
                                    'inline-flex rounded-lg border px-2 py-1 text-xs font-medium',
                                    entry.status
                                      ? ATTENDANCE_COLORS[entry.status]
                                      : 'border-border bg-muted text-muted-foreground',
                                  )}
                                >
                                  {statusName(entry.status)}
                                </span>
                              )}
                            </TableCell>
                            <TableCell>
                              {editable && reasonRequired(entry.status) ? (
                                <Input
                                  aria-label={`${t('attendance.reason')}: ${student.khmerName}`}
                                  aria-invalid={Boolean(errors[student.id])}
                                  value={entry.reason}
                                  onChange={(event) =>
                                    update(student.id, { reason: event.target.value })
                                  }
                                />
                              ) : (
                                <span className="text-sm text-muted-foreground">
                                  {entry.reason || '—'}
                                </span>
                              )}
                            </TableCell>
                            <TableCell>
                              {editable && entry.status === 'EXCUSED_LEAVE' ? (
                                <Input
                                  aria-label={`${t('attendance.authorizationDetails')}: ${student.khmerName}`}
                                  value={entry.authorizationDetails}
                                  onChange={(event) =>
                                    update(student.id, { authorizationDetails: event.target.value })
                                  }
                                />
                              ) : (
                                <span className="text-sm text-muted-foreground">
                                  {entry.authorizationDetails || '—'}
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {classRows.length === 0 ? (
                    <EmptyState title={t('attendance.noStudents')} />
                  ) : null}
                </CardContent>
              </Card>
            </TabsContent>
            <TabsContent value="history">
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {[
                          'common.name',
                          'attendance.session',
                          'attendance.status',
                          'attendance.reason',
                          'common.updatedAt',
                        ].map((label) => (
                          <TableHead key={label}>{t(label)}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {existing.map((record) => {
                        const student = rows.find(
                          (row) => row.student.id === record.studentId,
                        )?.student;
                        return (
                          <TableRow key={record.id}>
                            <TableCell>
                              {student
                                ? language === 'km'
                                  ? student.khmerName
                                  : student.englishName || student.khmerName
                                : '—'}
                            </TableCell>
                            <TableCell>
                              {activeSession
                                ? language === 'km'
                                  ? activeSession.nameKm
                                  : activeSession.nameEn
                                : record.sessionId}
                            </TableCell>
                            <TableCell>{statusName(record.status)}</TableCell>
                            <TableCell>{record.reason || '—'}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatDateTime(record.updatedAt, language)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {!existing.length ? (
                    <EmptyState
                      title={t('common.noData')}
                      description={t('attendance.noFilteredHistory')}
                    />
                  ) : null}
                </CardContent>
              </Card>
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
