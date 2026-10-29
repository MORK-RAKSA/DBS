import { teacherHasSubject } from '@/lib/teacher-subjects';
import { classLabel } from '@/lib/school-labels';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import {
  BookOpen,
  Calendar,
  Clock,
  Eye,
  GraduationCap,
  Mail,
  Pencil,
  Phone,
  Plus,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { StatusBadge } from '@/components/data/status-badge';
import { Button } from '@/components/ui/button';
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
import { Badge, Checkbox } from '@/components/ui/primitives';
import { Field, FormGrid } from '@/components/forms/field';
import { FormCard, RecordFormLayout } from '@/components/forms/record-form-layout';
import { AddressFields } from '@/components/forms/address-fields';
import {
  useClassesForYear,
  useCollection,
  useSchool,
  useSelectedAcademicYear,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { emptyAddress } from '@/data/cambodia';
import { getDb } from '@/services/runtime';
import { TeacherPortrait } from '@/components/files/teacher-portrait';
import { FileUpload } from '@/components/files/file-upload';
import { uploadFile, validateFile } from '@/services/files/file-service';
import { nextTeacherCode } from '@/services/teacher-code';
import { uuid } from '@/lib/id';
import { errorMessage } from '@/lib/utils';
import { cambodiaToday, formatDate, weekdayKey } from '@/lib/date';
import type { CambodiaAddress, EmploymentStatus, EntityOf, Gender } from '@/types/domain';

interface TeacherState {
  teacherCode: string;
  khmerName: string;
  englishName: string;
  gender: Gender;
  dateOfBirth: string;
  phone: string;
  email: string;
  address: CambodiaAddress;
  employmentStatus: EmploymentStatus;
  joiningDate: string;
  subjectIds: string[];
  notes: string;
}

export function TeachersPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const teachers = useCollection('teachers');
  const subjects = useCollection('subjects');
  const year = useSelectedAcademicYear();
  const assignments = useCollection('teachingAssignments');
  const homerooms = useCollection('homeroomAssignments');
  const { can } = usePermissions();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const highlight = searchParams.get('highlight');
  const [profileTeacher, setProfileTeacher] = useState<EntityOf<'teachers'> | null>(null);

  useEffect(() => {
    if (highlight && teachers.length > 0) {
      const match = teachers.find((t) => t.id === highlight);
      if (match) setProfileTeacher(match);
    }
  }, [highlight, teachers]);

  const columns = useMemo<ColumnDef<EntityOf<'teachers'>, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('common.name'),
        accessorFn: (teacher) => `${teacher.khmerName} ${teacher.englishName}`,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setProfileTeacher(row.original)}
            className="flex items-center gap-3 text-left group cursor-pointer"
          >
            <TeacherPortrait teacher={row.original} className="w-10 text-sm" />
            <span>
              <p className="font-medium group-hover:text-primary transition-colors">
                {row.original.khmerName}
              </p>
              <p className="text-xs text-muted-foreground">{row.original.englishName || '—'}</p>
            </span>
          </button>
        ),
      },
      {
        accessorKey: 'teacherCode',
        header: t('teachers.code'),
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.teacherCode}</span>,
      },
      {
        id: 'subjects',
        header: t('teachers.subjects'),
        accessorFn: (teacher) =>
          teacher.subjectIds
            .map((id) => subjects.find((subject) => subject.id === id)?.nameEn)
            .filter(Boolean)
            .join(', '),
        cell: ({ row }) => {
          const names = row.original.subjectIds
            .map((id) => subjects.find((subject) => subject.id === id))
            .filter((subject): subject is EntityOf<'subjects'> => Boolean(subject));
          return names.length === 0 ? (
            <span className="text-xs text-muted-foreground">{t('teachers.noSubjects')}</span>
          ) : (
            <div className="flex flex-wrap gap-1">
              {names.slice(0, 3).map((subject) => (
                <Badge key={subject.id} variant="secondary">
                  {language === 'km' ? subject.nameKm : subject.nameEn}
                </Badge>
              ))}
              {names.length > 3 ? <Badge variant="muted">+{names.length - 3}</Badge> : null}
            </div>
          );
        },
      },
      {
        id: 'classes',
        header: t('teachers.assignedClasses'),
        accessorFn: (teacher) =>
          assignments.filter(
            (item) => item.teacherId === teacher.id && item.academicYearId === year?.id,
          ).length +
          homerooms.filter(
            (item) => item.teacherId === teacher.id && item.academicYearId === year?.id,
          ).length,
        cell: ({ row }) => (
          <span className="text-sm">
            {
              assignments.filter(
                (item) => item.teacherId === row.original.id && item.academicYearId === year?.id,
              ).length
            }{' '}
            {t('nav.assignments').toLowerCase()}
            {' · '}
            {
              homerooms.filter(
                (item) => item.teacherId === row.original.id && item.academicYearId === year?.id,
              ).length
            }{' '}
            {t('teachers.homeroom').toLowerCase()}
          </span>
        ),
      },
      { accessorKey: 'phone', header: t('common.phone') },
      {
        accessorKey: 'joiningDate',
        header: t('teachers.joiningDate'),
        cell: ({ row }) => formatDate(row.original.joiningDate, language),
      },
      {
        accessorKey: 'employmentStatus',
        header: t('common.status'),
        cell: ({ row }) => <StatusBadge status={row.original.employmentStatus} />,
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
              onClick={() => setProfileTeacher(row.original)}
              aria-label={t('common.view') || 'View Profile'}
            >
              <Eye className="size-4" />
            </Button>
            {can('TEACHER_UPDATE') ? (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => navigate(`/teachers/${row.original.id}/edit`)}
                aria-label={t('common.edit')}
              >
                <Pencil className="size-4" />
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [t, language, subjects, assignments, homerooms, year?.id, can, highlight, navigate],
  );

  return (
    <div>
      <PageHeader
        title={t('teachers.title')}
        subtitle={t('teachers.subtitle')}
        actions={
          can('TEACHER_CREATE') ? (
            <Button onClick={() => navigate('/teachers/new')}>
              <Plus className="size-4" />
              {t('teachers.add')}
            </Button>
          ) : null
        }
      />
      <DataTable
        data={teachers}
        columns={columns}
        getRowId={(teacher) => teacher.id}
        searchPlaceholder={t('common.searchPlaceholder')}
        emptyTitle={t('common.noData')}
      />

      <Dialog
        open={Boolean(profileTeacher)}
        onOpenChange={(val) => !val && setProfileTeacher(null)}
      >
        {profileTeacher ? (
          <TeacherProfileDialog teacher={profileTeacher} onClose={() => setProfileTeacher(null)} />
        ) : null}
      </Dialog>
    </div>
  );
}

function TeacherProfileDialog({
  teacher,
  onClose,
}: {
  teacher: EntityOf<'teachers'>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const year = useSelectedAcademicYear();
  const school = useSchool();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const classes = useClassesForYear(year?.id);
  const subjects = useCollection('subjects');
  const assignments = useCollection('teachingAssignments');
  const homerooms = useCollection('homeroomAssignments');
  const scheduleEntries = useCollection('scheduleEntries');

  // Subjects this teacher is qualified to teach
  const teacherSubjects = useMemo(
    () => subjects.filter((s) => teacher.subjectIds.includes(s.id)),
    [subjects, teacher.subjectIds],
  );

  // Teaching assignments for current year
  const teacherAssignments = useMemo(
    () =>
      assignments.filter(
        (a) => a.teacherId === teacher.id && a.academicYearId === year?.id && !a.deleted,
      ),
    [assignments, teacher.id, year?.id],
  );

  // Homeroom assignments for current year
  const teacherHomeroom = useMemo(
    () =>
      homerooms.find(
        (h) => h.teacherId === teacher.id && h.academicYearId === year?.id && !h.deleted,
      ),
    [homerooms, teacher.id, year?.id],
  );

  const homeroomClass = useMemo(
    () => (teacherHomeroom ? classes.find((c) => c.id === teacherHomeroom.classId) : null),
    [teacherHomeroom, classes],
  );

  // Unique classes taught by this teacher
  const assignedClasses = useMemo(() => {
    const classIds = new Set<string>();
    if (teacherHomeroom) classIds.add(teacherHomeroom.classId);
    for (const a of teacherAssignments) classIds.add(a.classId);
    return classes.filter((c) => classIds.has(c.id));
  }, [classes, teacherHomeroom, teacherAssignments]);

  const periods = useMemo(
    () => [...(school?.periods ?? [])].sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [school?.periods],
  );
  const days = school?.schoolDays ?? [1, 2, 3, 4, 5];

  const teacherSchedule = useMemo(
    () =>
      scheduleEntries.filter(
        (s) => s.teacherId === teacher.id && s.academicYearId === year?.id && !s.deleted,
      ),
    [scheduleEntries, teacher.id, year?.id],
  );

  return (
    <DialogContent wide>
      <DialogHeader>
        <DialogTitle className="flex items-center justify-between gap-4">
          <span>{t('teachers.profile') || 'Teacher Profile'}</span>
          <StatusBadge status={teacher.employmentStatus} />
        </DialogTitle>
      </DialogHeader>

      <div className="space-y-4 max-h-[72vh] overflow-y-auto pr-1 scrollbar-thin">
        {/* Header Info Card */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-xl border bg-muted/20 p-4">
          <TeacherPortrait teacher={teacher} />
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-lg font-bold truncate">{teacher.khmerName}</h2>
            <p className="text-sm text-muted-foreground truncate">{teacher.englishName || '—'}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground">
              <span className="font-mono bg-muted px-1.5 py-0.5 rounded">
                {teacher.teacherCode}
              </span>
              {teacher.phone ? (
                <span className="flex items-center gap-1">
                  <Phone className="size-3" /> {teacher.phone}
                </span>
              ) : null}
              {teacher.email ? (
                <span className="flex items-center gap-1">
                  <Mail className="size-3" /> {teacher.email}
                </span>
              ) : null}
              <span className="flex items-center gap-1">
                <Calendar className="size-3" /> {formatDate(teacher.joiningDate, language)}
              </span>
            </div>
          </div>
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t('teachers.documents')}</h3>
          <FileUpload ownerType="teacher" ownerId={teacher.id} readOnly />
        </section>
        {teacherSchedule.some(
          (entry) => entry.subjectId && !teacherHasSubject(teacher, entry.subjectId),
        ) ? (
          <p
            role="status"
            className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm"
          >
            {t('schedule.subjectMismatchHint')}
          </p>
        ) : null}
        {/* Assigned Subjects */}
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
            <BookOpen className="size-3.5" />
            {t('teachers.subjects')} ({teacherSubjects.length})
          </h3>
          {teacherSubjects.length === 0 ? (
            <p className="text-xs text-muted-foreground italic">{t('teachers.noSubjects')}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {teacherSubjects.map((subject) => (
                <Badge key={subject.id} variant="secondary" className="px-2.5 py-1">
                  {language === 'km' ? subject.nameKm : subject.nameEn} ({subject.code})
                </Badge>
              ))}
            </div>
          )}
        </div>

        {/* Assigned Classes */}
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
            <GraduationCap className="size-3.5" />
            {t('teachers.assignedClasses')} ({assignedClasses.length})
          </h3>
          {assignedClasses.length === 0 ? (
            <p className="text-xs text-muted-foreground italic">
              {t('teachers.noClasses') || 'No classes currently assigned.'}
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {assignedClasses.map((cls) => {
                const isHomeroom = homeroomClass?.id === cls.id;
                const classAssignedSubjects = teacherAssignments
                  .filter((a) => a.classId === cls.id)
                  .map((a) => subjects.find((s) => s.id === a.subjectId))
                  .filter(Boolean);

                return (
                  <div key={cls.id} className="rounded-lg border p-2.5 bg-card space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">{classLabel(cls)}</span>
                      {isHomeroom ? (
                        <Badge variant="default" className="text-[10px] py-0 px-1.5">
                          {t('teachers.homeroom')}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {cls.room ? `${t('classes.room')}: ${cls.room}` : '—'}
                    </p>
                    {classAssignedSubjects.length > 0 ? (
                      <p className="text-[10px] text-primary truncate">
                        {classAssignedSubjects
                          .map((s) => (language === 'km' ? s?.nameKm : s?.nameEn))
                          .join(', ')}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Weekly Teaching Schedule */}
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
            <Clock className="size-3.5" />
            {t('schedule.title')} ({teacherSchedule.length} {t('schedule.periods') || 'periods'})
          </h3>
          {periods.length === 0 ? (
            <p className="text-xs text-muted-foreground italic">{t('schedule.noPeriods')}</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-muted/40 border-b">
                    <th className="p-2 text-left w-24">{t('schedule.period')}</th>
                    {days.map((day) => (
                      <th key={day} className="p-2 text-center">
                        {t(weekdayKey(day))}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periods.map((period) => (
                    <tr key={period.id} className="border-b last:border-b-0">
                      <td className="p-2 bg-muted/20 align-top">
                        <span className="font-medium block">
                          {language === 'km' ? period.labelKm : period.labelEn}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {period.startTime}–{period.endTime}
                        </span>
                      </td>
                      {days.map((day) => {
                        if (period.isBreak) {
                          return (
                            <td
                              key={day}
                              className="p-1 bg-muted/10 text-center text-[10px] text-muted-foreground"
                            >
                              —
                            </td>
                          );
                        }
                        const entry = teacherSchedule.find(
                          (e) => e.dayOfWeek === day && e.periodId === period.id,
                        );
                        if (!entry) {
                          return (
                            <td key={day} className="p-1 text-center text-muted-foreground/30">
                              ·
                            </td>
                          );
                        }
                        const cls = classes.find((c) => c.id === entry.classId);
                        const sub = subjects.find((s) => s.id === entry.subjectId);
                        return (
                          <td key={day} className="p-1 align-top text-center">
                            <div className="rounded bg-primary/10 border border-primary/20 p-1">
                              <span className="font-bold text-primary block">
                                {cls ? classLabel(cls) : '—'}
                              </span>
                              <span className="text-[10px] truncate block text-muted-foreground">
                                {sub ? (language === 'km' ? sub.nameKm : sub.nameEn) : ''}
                              </span>
                              {entry.room ? (
                                <span className="text-[9px] text-muted-foreground block">
                                  {entry.room}
                                </span>
                              ) : null}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <DialogFooter className="gap-2">
        <Button variant="outline" onClick={onClose}>
          {t('common.close') || 'Close'}
        </Button>
        {can('TEACHER_UPDATE') ? (
          <Button
            onClick={() => {
              onClose();
              navigate(`/teachers/${teacher.id}/edit`);
            }}
            className="gap-1.5"
          >
            <Pencil className="size-3.5" />
            {t('common.edit')}
          </Button>
        ) : null}
      </DialogFooter>
    </DialogContent>
  );
}

function TeacherForm({
  teacher,
  subjects,
  onClose,
}: {
  teacher: EntityOf<'teachers'> | null;
  subjects: EntityOf<'subjects'>[];
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState<TeacherState>({
    teacherCode: teacher?.teacherCode ?? '',
    khmerName: teacher?.khmerName ?? '',
    englishName: teacher?.englishName ?? '',
    gender: teacher?.gender ?? 'MALE',
    dateOfBirth: teacher?.dateOfBirth ?? '',
    phone: teacher?.phone ?? '',
    email: teacher?.email ?? '',
    address: teacher?.address ?? emptyAddress(),
    employmentStatus: teacher?.employmentStatus ?? 'ACTIVE',
    joiningDate: teacher?.joiningDate ?? cambodiaToday(),
    subjectIds: teacher?.subjectIds ?? [],
    notes: teacher?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [teacherId] = useState(() => teacher?.id ?? uuid());
  const [saved, setSaved] = useState(Boolean(teacher));
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [documents, setDocuments] = useState<File[]>([]);
  const [ratio, setRatio] = useState<'3:4' | '4:6'>(teacher?.photoAspectRatio ?? '3:4');
  useEffect(() => {
    if (!photoFile) {
      setPhotoUrl(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      const code = teacher?.teacherCode || nextTeacherCode(db.list('teachers'));
      const payload = {
        teacherCode: code,
        photoAspectRatio: ratio,
        khmerName: form.khmerName.trim(),
        englishName: form.englishName.trim(),
        gender: form.gender,
        dateOfBirth: form.dateOfBirth || null,
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address,
        employmentStatus: form.employmentStatus,
        joiningDate: form.joiningDate || cambodiaToday(),
        subjectIds: form.subjectIds,
        notes: form.notes.trim(),
      };
      if (saved)
        await db.repos.teachers.update(teacherId, {
          ...payload,
          teacherCode: db.read('teachers', teacherId)?.teacherCode ?? code,
        });
      else {
        await db.repos.teachers.create({ ...payload, photoFileId: null }, { id: teacherId });
        setSaved(true);
      }
      if (photoFile) {
        const photo = await uploadFile({
          file: photoFile,
          ownerType: 'teacher-photo',
          ownerId: teacherId,
        });
        await db.repos.teachers.update(teacherId, { photoFileId: photo.id });
        setPhotoFile(null);
      }
      for (const document of documents) {
        const file = await uploadFile({ file: document, ownerType: 'teacher', ownerId: teacherId });
        const existing = db.read('teachers', teacherId)?.documentFileIds ?? [];
        await db.repos.teachers.update(teacherId, { documentFileIds: [...existing, file.id] });
        setDocuments((items) => items.filter((item) => item !== document));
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
    <FormCard className="space-y-5">
      <div className="space-y-4">
        <section className="flex flex-wrap items-start gap-5 rounded-xl border bg-muted/20 p-4">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={t('teachers.photo')}
              className={
                ratio === '4:6'
                  ? 'w-24 aspect-[4/6] rounded-lg object-cover'
                  : 'w-24 aspect-[3/4] rounded-lg object-cover'
              }
            />
          ) : teacher ? (
            <TeacherPortrait teacher={{ ...teacher, photoAspectRatio: ratio }} />
          ) : (
            <div className="flex w-24 aspect-[3/4] items-center justify-center rounded-lg border bg-muted text-xs text-muted-foreground">
              {t('teachers.photo')}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-3">
            <p className="text-sm font-semibold">{t('teachers.photo')}</p>
            <p className="text-xs text-muted-foreground">{t('teachers.photoHint')}</p>
            <div className="flex flex-wrap gap-3">
              <Input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label={t('teachers.photo')}
                className="max-w-xs"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  try {
                    validateFile(file);
                    if (!file.type.startsWith('image/')) throw new Error(t('teachers.photoHint'));
                    setPhotoFile(file);
                  } catch (cause) {
                    toast.error(errorMessage(cause));
                  }
                }}
              />
              <Select value={ratio} onValueChange={(value) => setRatio(value as '3:4' | '4:6')}>
                <SelectTrigger className="w-32" aria-label={t('teachers.photoSize')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3:4">3 × 4</SelectItem>
                  <SelectItem value="4:6">4 × 6</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>
        <FormGrid columns={3}>
          <Field label={t('teachers.code')} hint={t('teachers.autoCodeHint')}>
            <Input
              readOnly
              value={
                teacher?.teacherCode ??
                getDb().read('teachers', teacherId)?.teacherCode ??
                nextTeacherCode(getDb().list('teachers'))
              }
              className="bg-muted font-mono"
            />
          </Field>
          <Field label={t('teachers.khmerName')} required>
            <Input
              value={form.khmerName}
              onChange={(event) => setForm({ ...form, khmerName: event.target.value })}
              autoFocus
            />
          </Field>
          <Field label={t('teachers.englishName')}>
            <Input
              value={form.englishName}
              onChange={(event) => setForm({ ...form, englishName: event.target.value })}
            />
          </Field>
          <Field label={t('common.gender')}>
            <Select
              value={form.gender}
              onValueChange={(value) => setForm({ ...form, gender: value as Gender })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['MALE', 'FEMALE', 'OTHER'] as const).map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`genders.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('common.dateOfBirth')}>
            <Input
              type="date"
              value={form.dateOfBirth}
              onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })}
            />
          </Field>
          <Field label={t('teachers.joiningDate')}>
            <Input
              type="date"
              value={form.joiningDate}
              onChange={(event) => setForm({ ...form, joiningDate: event.target.value })}
            />
          </Field>
          <Field label={t('common.phone')}>
            <Input
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </Field>
          <Field label={t('common.email')}>
            <Input
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </Field>
          <Field label={t('teachers.employmentStatus')}>
            <Select
              value={form.employmentStatus}
              onValueChange={(value) =>
                setForm({ ...form, employmentStatus: value as EmploymentStatus })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['ACTIVE', 'ON_LEAVE', 'RESIGNED', 'RETIRED'] as const).map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`status.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </FormGrid>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t('teachers.subjects')}</p>
          <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-3">
            {subjects.map((subject) => (
              <label
                key={subject.id}
                className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-muted"
              >
                <Checkbox
                  checked={form.subjectIds.includes(subject.id)}
                  onCheckedChange={(checked) =>
                    setForm({
                      ...form,
                      subjectIds: checked
                        ? [...form.subjectIds, subject.id]
                        : form.subjectIds.filter((id) => id !== subject.id),
                    })
                  }
                />
                <span className="truncate">
                  {i18n.language.startsWith('km')
                    ? subject.nameKm || subject.nameEn
                    : subject.nameEn || subject.nameKm}
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t('common.address')}</p>
          <AddressFields
            value={form.address}
            onChange={(address) => setForm({ ...form, address })}
          />
        </div>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t('teachers.documents')}</h3>
          <Input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf"
            aria-label={t('teachers.documents')}
            onChange={(event) => {
              try {
                const chosen = Array.from(event.target.files ?? []);
                chosen.forEach(validateFile);
                setDocuments((items) => [...items, ...chosen]);
              } catch (cause) {
                toast.error(errorMessage(cause));
              }
              event.target.value = '';
            }}
          />
          {documents.length ? (
            <ul className="space-y-1 text-xs">
              {documents.map((file, index) => (
                <li
                  key={`${file.name}-${index}`}
                  className="flex items-center justify-between gap-2"
                >
                  <span>{file.name}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDocuments((items) => items.filter((_, i) => i !== index))}
                  >
                    {t('common.remove')}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {saved ? (
            <FileUpload ownerType="teacher" ownerId={teacherId} readOnly />
          ) : (
            <p className="text-xs text-muted-foreground">{t('teachers.documentsHint')}</p>
          )}
        </section>
        <Field label={t('common.notes')}>
          <Textarea
            value={form.notes}
            onChange={(event) => setForm({ ...form, notes: event.target.value })}
            rows={2}
          />
        </Field>
        {error ? (
          <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p>
        ) : null}
      </div>
      <div className="-mx-5 -mb-6 flex flex-col-reverse items-stretch gap-2 border-t bg-card/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:items-center sm:justify-end sm:px-6">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button onClick={submit} loading={busy} disabled={!form.khmerName.trim()}>
          {t('common.save')}
        </Button>
      </div>
    </FormCard>
  );
}

export function TeacherFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const teachers = useCollection('teachers');
  const subjects = useCollection('subjects');
  const teacher = id ? (teachers.find((item) => item.id === id) ?? null) : null;
  const editing = Boolean(id);

  return (
    <RecordFormLayout
      backTo="/teachers"
      backLabel={t('common.back')}
      title={editing ? t('teachers.edit') : t('teachers.add')}
      description={t('teachers.subtitle')}
    >
      <TeacherForm teacher={teacher} subjects={subjects} onClose={() => navigate('/teachers')} />
    </RecordFormLayout>
  );
}
