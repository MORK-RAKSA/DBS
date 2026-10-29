import { gradeLabel, classLabel } from '@/lib/school-labels';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus, Users } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { Button } from '@/components/ui/button';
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
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/primitives';
import { Field, FormGrid } from '@/components/forms/field';
import { EmptyState } from '@/components/feedback/empty-state';
import { StatusBadge } from '@/components/data/status-badge';
import { ClassRosterView } from '@/modules/classes/class-roster-view';
import {
  useSchool,
  useClassesForYear,
  useCollection,
  useSelectedAcademicYear,
  useStudentRows,
  useTeacherScope,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import { CLASS_LETTERS, GRADES } from '@/lib/constants';
import { cambodiaToday } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import type { EntityOf } from '@/types/domain';

export function ClassesPage() {
  const { t } = useTranslation();
  const year = useSelectedAcademicYear();
  const classes = useClassesForYear(year?.id);
  const teachers = useCollection('teachers');
  const attendance = useCollection('attendance');
  const rows = useStudentRows(year?.id);
  const { can } = usePermissions();
  const [params] = useSearchParams();
  const [gradeFilter, setGradeFilter] = useState(params.get('grade') ?? 'ALL');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EntityOf<'classes'> | null>(null);
  const [roster, setRoster] = useState<EntityOf<'classes'> | null>(null);

  const today = cambodiaToday();
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of rows) {
      if (row.enrollment?.classId)
        map.set(row.enrollment.classId, (map.get(row.enrollment.classId) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const columns = useMemo<ColumnDef<EntityOf<'classes'>, unknown>[]>(
    () => [
      {
        id: 'class',
        header: t('classes.fullName'),
        accessorFn: (item) => item.gradeNumber * 100 + item.label.charCodeAt(0),
        cell: ({ row }) => (
          <div>
            <p className="font-medium">
              {gradeLabel(row.original.gradeNumber)} · {row.original.label}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('classes.room')}: {row.original.room || '—'}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'room',
        header: t('classes.room'),
        cell: ({ row }) => row.original.room || '—',
      },
      {
        id: 'homeroom',
        header: t('classes.homeroomTeacher'),
        accessorFn: (item) =>
          teachers.find((teacher) => teacher.id === item.homeroomTeacherId)?.khmerName,
        cell: ({ row }) => {
          const teacher = teachers.find((item) => item.id === row.original.homeroomTeacherId);
          return teacher ? (
            teacher.khmerName
          ) : (
            <span className="text-xs text-muted-foreground">{t('classes.noHomeroom')}</span>
          );
        },
      },
      {
        id: 'students',
        header: t('classes.roster'),
        accessorFn: (item) => counts.get(item.id) ?? 0,
        cell: ({ row }) => (
          <Badge variant="secondary">
            {counts.get(row.original.id) ?? 0} / {row.original.capacity}
          </Badge>
        ),
      },
      {
        id: 'attendance',
        header: t('nav.attendance'),
        accessorFn: (item) =>
          attendance.some((record) => record.classId === item.id && record.date === today),
        cell: ({ row }) =>
          attendance.some(
            (record) => record.classId === row.original.id && record.date === today,
          ) ? (
            <StatusBadge status="APPROVED" label={t('attendance.submitted')} />
          ) : (
            <StatusBadge status="PENDING" label={t('dashboard.notSubmitted')} />
          ),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setRoster(row.original)}
              aria-label={t('classes.roster')}
            >
              <Users className="size-4" />
            </Button>
            {can('CLASS_UPDATE') ? (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => {
                  setEditing(row.original);
                  setOpen(true);
                }}
                aria-label={t('common.edit')}
              >
                <Pencil className="size-4" />
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [t, teachers, counts, attendance, today, can],
  );

  const { assignedClassIds } = useTeacherScope();

  const filtered = classes.filter(
    (item) =>
      (!assignedClassIds || assignedClassIds.has(item.id)) &&
      (gradeFilter === 'ALL' || item.gradeNumber === Number(gradeFilter)),
  );

  if (!year) {
    return <EmptyState title={t('years.noYears')} />;
  }

  return (
    <div>
      <PageHeader
        title={t('classes.title')}
        subtitle={`${t('classes.subtitle')} · ${year.label}`}
        actions={
          can('CLASS_CREATE') ? (
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus className="size-4" />
              {t('classes.add')}
            </Button>
          ) : null
        }
      />
      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(item) => item.id}
        searchPlaceholder={t('common.searchPlaceholder')}
        emptyTitle={t('classes.title')}
        emptyDescription={t('grades.noClasses')}
        toolbar={
          <Select value={gradeFilter} onValueChange={setGradeFilter}>
            <SelectTrigger className="w-[140px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{t('grades.allGrades')}</SelectItem>
              {GRADES.map((grade) => (
                <SelectItem key={grade} value={String(grade)}>
                  {gradeLabel(grade)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          <ClassForm
            schoolClass={editing}
            yearId={year.id}
            teachers={teachers}
            onClose={() => {
              setOpen(false);
              setEditing(null);
            }}
          />
        ) : null}
      </Dialog>

      <Dialog open={Boolean(roster)} onOpenChange={(value) => !value && setRoster(null)}>
        {roster ? (
          <DialogContent className="sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>
                {t('classes.roster')} · {classLabel(roster)}
              </DialogTitle>
            </DialogHeader>
            <ClassRosterView
              classId={roster.id}
              classLabel={roster.label}
              classGrade={roster.gradeNumber}
              onClose={() => setRoster(null)}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function ClassForm({
  schoolClass,
  yearId,
  teachers,
  onClose,
}: {
  schoolClass: EntityOf<'classes'> | null;
  yearId: string;
  teachers: EntityOf<'teachers'>[];
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const school = useSchool();
  const [form, setForm] = useState({
    attendanceSessionId: schoolClass?.attendanceSessionId ?? '',
    gradeNumber: schoolClass?.gradeNumber ?? 7,
    label: schoolClass?.label ?? 'A',
    room: schoolClass?.room ?? '',
    capacity: schoolClass?.capacity ?? 45,
    homeroomTeacherId: schoolClass?.homeroomTeacherId ?? '',
    notes: schoolClass?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      const payload = {
        gradeNumber: form.gradeNumber,
        attendanceSessionId: form.attendanceSessionId || null,
        label: form.label,
        academicYearId: yearId,
        room: form.room,
        capacity: Number(form.capacity),
        homeroomTeacherId: form.homeroomTeacherId || null,
        status: 'ACTIVE' as const,
        notes: form.notes,
      };
      if (schoolClass) {
        await db.repos.classes.update(schoolClass.id, payload);
      } else {
        const created = await db.repos.classes.create(payload);
        if (form.homeroomTeacherId) {
          await db.repos.homeroomAssignments.create({
            teacherId: form.homeroomTeacherId,
            classId: created.id,
            academicYearId: yearId,
            startDate: cambodiaToday(),
            endDate: null,
            notes: '',
          });
        }
      }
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
        <DialogTitle>{schoolClass ? t('classes.edit') : t('classes.add')}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4">
        <FormGrid>
          <Field label={t('classes.grade')} required>
            <Select
              value={String(form.gradeNumber)}
              onValueChange={(value) => setForm({ ...form, gradeNumber: Number(value) })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GRADES.map((grade) => (
                  <SelectItem key={grade} value={String(grade)}>
                    {gradeLabel(grade)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('classes.label')} hint={t('classes.labelHint')} required>
            <Select
              value={form.label}
              onValueChange={(value) => setForm({ ...form, label: value })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CLASS_LETTERS.map((letter) => (
                  <SelectItem key={letter} value={letter}>
                    {classLabel({ gradeNumber: form.gradeNumber, label: letter })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('attendance.session')}>
            <Select
              value={form.attendanceSessionId || 'DEFAULT'}
              onValueChange={(value) =>
                setForm({ ...form, attendanceSessionId: value === 'DEFAULT' ? '' : value })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DEFAULT">{t('sessions.default')}</SelectItem>
                {school?.attendanceSessions.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {t('sessions.named', {
                      name: i18n.language.startsWith('km') ? item.nameKm : item.nameEn,
                      start: item.startTime,
                      end: item.endTime,
                    })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('classes.room')}>
            <Input
              value={form.room}
              onChange={(event) => setForm({ ...form, room: event.target.value })}
            />
          </Field>
          <Field label={t('classes.capacity')}>
            <Input
              type="number"
              min={1}
              max={200}
              value={form.capacity}
              onChange={(event) => setForm({ ...form, capacity: Number(event.target.value) })}
            />
          </Field>
          <Field label={t('classes.homeroomTeacher')} className="sm:col-span-2">
            <Select
              value={form.homeroomTeacherId || 'NONE'}
              onValueChange={(value) =>
                setForm({ ...form, homeroomTeacherId: value === 'NONE' ? '' : value })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder={t('classes.noHomeroom')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">{t('common.noneSelected')}</SelectItem>
                {teachers.map((teacher) => (
                  <SelectItem key={teacher.id} value={teacher.id}>
                    {teacher.khmerName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </FormGrid>
        {error ? (
          <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p>
        ) : null}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button onClick={submit} loading={busy}>
          {t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
