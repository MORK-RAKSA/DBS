import { teacherHasSubject } from '@/lib/teacher-subjects';
import { ClassAcademicConfig } from '@/components/forms/class-academic-config';
import { classLabel } from '@/lib/school-labels';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, Search, Trash2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/primitives';
import { Field, FormGrid } from '@/components/forms/field';
import {
  useClassesForYear,
  useCollection,
  useLookupMaps,
  useSelectedAcademicYear,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import { formatDate, cambodiaToday } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import type { EntityOf } from '@/types/domain';

export function AssignmentsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const year = useSelectedAcademicYear();
  const teaching = useCollection('teachingAssignments');
  const homeroom = useCollection('homeroomAssignments');
  const teachers = useCollection('teachers');
  const subjects = useCollection('subjects');
  const classes = useClassesForYear(year?.id);
  const { classMap, subjectMap, teacherMap } = useLookupMaps();
  const { can } = usePermissions();
  const [pendingDelete, setPendingDelete] = useState<{
    collection: 'teachingAssignments' | 'homeroomAssignments';
    record: EntityOf<'teachingAssignments'> | EntityOf<'homeroomAssignments'>;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState('');
  const [academicClass, setAcademicClass] = useState<string | null>(null);
  const [tab, setTab] = useState<'teaching' | 'homeroom'>('teaching');
  const [openTeaching, setOpenTeaching] = useState(false);
  const [openHomeroom, setOpenHomeroom] = useState(false);

  const matches = (item: EntityOf<'teachingAssignments'> | EntityOf<'homeroomAssignments'>) => {
    const teacher = teacherMap.get(item.teacherId);
    const cls = classMap.get(item.classId);
    const subject = 'subjectId' in item ? subjectMap.get(item.subjectId) : null;
    const text = [
      teacher?.khmerName,
      teacher?.englishName,
      teacher?.teacherCode,
      cls ? classLabel(cls) : '',
      cls?.room,
      subject?.nameKm,
      subject?.nameEn,
      subject?.code,
      item.startDate,
      item.endDate,
    ]
      .filter(Boolean)
      .join(' ')
      .normalize('NFC')
      .toLocaleLowerCase();
    return text.includes(search.trim().normalize('NFC').toLocaleLowerCase());
  };
  const yearTeaching = teaching.filter((item) => item.academicYearId === year?.id && matches(item));
  const yearHomeroom = homeroom.filter((item) => item.academicYearId === year?.id && matches(item));

  const teachingColumns = useMemo<ColumnDef<EntityOf<'teachingAssignments'>, unknown>[]>(
    () => [
      {
        id: 'teacher',
        header: t('assignments.teacher'),
        accessorFn: (item) => teacherMap.get(item.teacherId)?.khmerName,
        cell: ({ row }) => teacherMap.get(row.original.teacherId)?.khmerName ?? '—',
      },
      {
        id: 'subject',
        header: t('assignments.subject'),
        accessorFn: (item) => subjectMap.get(item.subjectId)?.nameEn,
        cell: ({ row }) => {
          const subject = subjectMap.get(row.original.subjectId);
          return subject ? (language === 'km' ? subject.nameKm : subject.nameEn) : '—';
        },
      },
      {
        id: 'class',
        header: t('assignments.class'),
        accessorFn: (item) => classMap.get(item.classId)?.label,
        cell: ({ row }) => {
          const cls = classMap.get(row.original.classId);
          return cls ? classLabel(cls) : '—';
        },
      },
      {
        accessorKey: 'startDate',
        header: t('assignments.startDate'),
        cell: ({ row }) => formatDate(row.original.startDate, language),
      },
      {
        accessorKey: 'endDate',
        header: t('assignments.endDate'),
        cell: ({ row }) =>
          row.original.endDate
            ? formatDate(row.original.endDate, language)
            : t('assignments.ongoing'),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) =>
          can('ASSIGNMENT_MANAGE') ? (
            <div className="flex items-center justify-end gap-2">
              {!row.original.endDate ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      await getDb().repos.teachingAssignments.update(row.original.id, {
                        endDate: cambodiaToday(),
                      });
                      toast.success(t('common.savedLocally'));
                    } catch (error) {
                      toast.error(errorMessage(error));
                    }
                  }}
                >
                  {t('assignments.endAssignment')}
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="icon-sm"
                className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                title={t('assignments.deleteTitle')}
                aria-label={`${t('assignments.deleteTitle')}: ${teacherMap.get(row.original.teacherId)?.khmerName ?? ''}`}
                onClick={() =>
                  setPendingDelete({ collection: 'teachingAssignments', record: row.original })
                }
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [t, teacherMap, subjectMap, classMap, language, can],
  );

  const homeroomColumns = useMemo<ColumnDef<EntityOf<'homeroomAssignments'>, unknown>[]>(
    () => [
      {
        id: 'teacher',
        header: t('assignments.teacher'),
        accessorFn: (item) => teacherMap.get(item.teacherId)?.khmerName,
        cell: ({ row }) => teacherMap.get(row.original.teacherId)?.khmerName ?? '—',
      },
      {
        id: 'class',
        header: t('assignments.class'),
        accessorFn: (item) => classMap.get(item.classId)?.label,
        cell: ({ row }) => {
          const cls = classMap.get(row.original.classId);
          return cls ? classLabel(cls) : '—';
        },
      },
      {
        accessorKey: 'startDate',
        header: t('assignments.startDate'),
        cell: ({ row }) => formatDate(row.original.startDate, language),
      },
      {
        accessorKey: 'endDate',
        header: t('assignments.endDate'),
        cell: ({ row }) =>
          row.original.endDate
            ? formatDate(row.original.endDate, language)
            : t('assignments.ongoing'),
      },
      {
        id: 'academics',
        header: t('academics.title'),
        cell: ({ row }) => (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAcademicClass(row.original.classId)}
          >
            {t('academics.title')}
          </Button>
        ),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) =>
          can('ASSIGNMENT_MANAGE') ? (
            <div className="flex items-center justify-end gap-2">
              {!row.original.endDate ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      await getDb().repos.homeroomAssignments.update(row.original.id, {
                        endDate: cambodiaToday(),
                      });
                      toast.success(t('common.savedLocally'));
                    } catch (error) {
                      toast.error(errorMessage(error));
                    }
                  }}
                >
                  {t('assignments.endAssignment')}
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="icon-sm"
                className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                title={t('assignments.deleteTitle')}
                aria-label={`${t('assignments.deleteTitle')}: ${teacherMap.get(row.original.teacherId)?.khmerName ?? ''}`}
                onClick={() =>
                  setPendingDelete({ collection: 'homeroomAssignments', record: row.original })
                }
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [t, teacherMap, classMap, language, can],
  );

  async function deleteAssignment() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    const db = getDb();
    setDeleting(true);
    try {
      await db.repos[target.collection].remove(target.record.id, target.record.revision);
      setPendingDelete(null);
      toast.success(t('assignments.deleted'), {
        description: t('assignments.deletedHint'),
        action: {
          label: t('common.undo'),
          onClick: () => {
            void db.repos[target.collection]
              .restore(target.record.id)
              .then(() => toast.success(t('assignments.restored')))
              .catch((cause) => toast.error(errorMessage(cause)));
          },
        },
      });
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title={t('assignments.title')}
        subtitle={`${t('assignments.subtitle')} · ${year?.label ?? ''}`}
        actions={
          can('ASSIGNMENT_MANAGE') ? (
            <Button
              className="shrink-0 whitespace-nowrap"
              onClick={() => (tab === 'teaching' ? setOpenTeaching(true) : setOpenHomeroom(true))}
            >
              <Plus className="size-4" />
              {tab === 'teaching' ? t('assignments.addTeaching') : t('assignments.addHomeroom')}
            </Button>
          ) : null
        }
      />
      <Tabs value={tab} onValueChange={(value) => setTab(value as 'teaching' | 'homeroom')}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div className="relative min-w-48 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label={t('common.search')}
              placeholder={t('common.searchPlaceholder')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <TabsList className="shrink-0">
            <TabsTrigger value="teaching">{t('assignments.teachingTab')}</TabsTrigger>
            <TabsTrigger value="homeroom">{t('assignments.homeroomTab')}</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="teaching">
          <DataTable
            hideSearch
            data={yearTeaching}
            columns={teachingColumns}
            getRowId={(item) => item.id}
            emptyTitle={t(search.trim() ? 'common.noResults' : 'assignments.noneTeaching')}
          />
        </TabsContent>
        <TabsContent value="homeroom">
          <DataTable
            hideSearch
            data={yearHomeroom}
            columns={homeroomColumns}
            getRowId={(item) => item.id}
            emptyTitle={t(search.trim() ? 'common.noResults' : 'assignments.noneHomeroom')}
          />
          <p className="mt-2 text-xs text-muted-foreground">{t('assignments.historyNote')}</p>
        </TabsContent>
      </Tabs>

      <AlertDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{t('assignments.deleteTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {pendingDelete
              ? `${teacherMap.get(pendingDelete.record.teacherId)?.khmerName ?? ''} · ${(() => {
                  const cls = classMap.get(pendingDelete.record.classId);
                  return cls ? classLabel(cls) : '';
                })()} — `
              : ''}
            {t('assignments.deleteHint')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void deleteAssignment();
              }}
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={Boolean(academicClass)}
        onOpenChange={(open) => !open && setAcademicClass(null)}
      >
        {academicClass ? (
          <ClassAcademicConfig classId={academicClass} onClose={() => setAcademicClass(null)} />
        ) : null}
      </Dialog>
      <Dialog open={openTeaching} onOpenChange={setOpenTeaching}>
        {openTeaching && year ? (
          <TeachingForm
            yearId={year.id}
            teachers={teachers}
            subjects={subjects}
            classes={classes}
            onClose={() => setOpenTeaching(false)}
          />
        ) : null}
      </Dialog>
      <Dialog open={openHomeroom} onOpenChange={setOpenHomeroom}>
        {openHomeroom && year ? (
          <HomeroomForm
            yearId={year.id}
            teachers={teachers}
            classes={classes}
            onClose={() => setOpenHomeroom(false)}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

function TeachingForm({
  yearId,
  teachers,
  subjects,
  classes,
  onClose,
}: {
  yearId: string;
  teachers: EntityOf<'teachers'>[];
  subjects: EntityOf<'subjects'>[];
  classes: EntityOf<'classes'>[];
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [teacherId, setTeacherId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [classId, setClassId] = useState('');
  const [startDate, setStartDate] = useState(cambodiaToday());
  const [endDate, setEndDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedClass = classes.find((item) => item.id === classId);
  const selectedTeacher = teachers.find((item) => item.id === teacherId);
  const availableSubjects = subjects.filter(
    (subject) =>
      subject.active &&
      (!selectedTeacher || teacherHasSubject(selectedTeacher, subject.id)) &&
      (!selectedClass || subject.gradeNumbers.includes(selectedClass.gradeNumber)),
  );

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (
        !availableSubjects.some((subject) => subject.id === subjectId) ||
        !teacherHasSubject(selectedTeacher, subjectId)
      )
        throw new Error(t('schedule.teacherSubjectError'));
      await getDb().repos.teachingAssignments.create({
        teacherId,
        subjectId,
        classId,
        academicYearId: yearId,
        startDate,
        endDate: endDate || null,
        notes: '',
      });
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
        <DialogTitle>{t('assignments.addTeaching')}</DialogTitle>
      </DialogHeader>
      <FormGrid>
        <Field label={t('assignments.teacher')}>
          <Select
            value={teacherId}
            onValueChange={(value) => {
              setTeacherId(value);
              setSubjectId('');
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {teachers.map((teacher) => (
                <SelectItem key={teacher.id} value={teacher.id}>
                  {teacher.khmerName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t('assignments.class')}>
          <Select
            value={classId}
            onValueChange={(value) => {
              setClassId(value);
              setSubjectId('');
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {classes.map((cls) => (
                <SelectItem key={cls.id} value={cls.id}>
                  {classLabel(cls)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t('assignments.subject')}>
          <Select value={subjectId} onValueChange={setSubjectId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableSubjects.map((subject) => (
                <SelectItem key={subject.id} value={subject.id}>
                  {i18n.language.startsWith('km')
                    ? subject.nameKm || subject.nameEn
                    : subject.nameEn || subject.nameKm}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t('assignments.startDate')}>
          <Input
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </Field>
        <Field label={t('assignments.endDate')}>
          <Input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        </Field>
      </FormGrid>
      {error ? (
        <p className="mt-3 rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button onClick={submit} loading={busy} disabled={!teacherId || !subjectId || !classId}>
          {t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function HomeroomForm({
  yearId,
  teachers,
  classes,
  onClose,
}: {
  yearId: string;
  teachers: EntityOf<'teachers'>[];
  classes: EntityOf<'classes'>[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [teacherId, setTeacherId] = useState('');
  const [classId, setClassId] = useState('');
  const [startDate, setStartDate] = useState(cambodiaToday());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await getDb().repos.homeroomAssignments.create({
        teacherId,
        classId,
        academicYearId: yearId,
        startDate,
        endDate: null,
        notes: '',
      });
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
        <DialogTitle>{t('assignments.addHomeroom')}</DialogTitle>
      </DialogHeader>
      <FormGrid>
        <Field label={t('assignments.teacher')}>
          <Select value={teacherId} onValueChange={setTeacherId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {teachers.map((teacher) => (
                <SelectItem key={teacher.id} value={teacher.id}>
                  {teacher.khmerName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t('assignments.class')}>
          <Select value={classId} onValueChange={setClassId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {classes.map((cls) => (
                <SelectItem key={cls.id} value={cls.id}>
                  {classLabel(cls)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t('assignments.startDate')}>
          <Input
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </Field>
      </FormGrid>
      {error ? (
        <p className="mt-3 rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button onClick={submit} loading={busy} disabled={!teacherId || !classId}>
          {t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
