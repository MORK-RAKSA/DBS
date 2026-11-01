import { classLabel } from '@/lib/school-labels';
import { gradeLabel } from '@/lib/school-labels';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  FileText,
  MapPin,
  Pencil,
  Phone,
  Search,
  X,
  Plus,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, Badge } from '@/components/ui/primitives';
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
import { StatusBadge } from '@/components/data/status-badge';
import { EmptyState } from '@/components/feedback/empty-state';
import { GuardianInformationForm } from './guardian-information-form';
import { GuardianLinkDialog } from './guardian-link-dialog';
import { FileUpload } from '@/components/files/file-upload';
import { fileObjectUrl } from '@/services/files/file-service';
import {
  useClassesForYear,
  useCollection,
  useLookupMaps,
  useSelectedAcademicYear,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import { formatAddress } from '@/data/cambodia';
import { formatDate } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import type { EntityOf } from '@/types/domain';

export function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const navigate = useNavigate();
  const year = useSelectedAcademicYear();
  const students = useCollection('students');
  const enrollments = useCollection('studentEnrollments');
  const links = useCollection('studentGuardians');
  const classes = useClassesForYear(year?.id);
  const { guardianMap, classMap } = useLookupMaps();
  const { can } = usePermissions();
  const [linking, setLinking] = useState(false);
  const [editingGuardianId, setEditingGuardianId] = useState<string | null>(null);
  const editingGuardian = editingGuardianId ? guardianMap.get(editingGuardianId) : null;
  const [transferOpen, setTransferOpen] = useState(false);
  const [classId, setClassId] = useState('');
  const [classSearch, setClassSearch] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const selected = classes.find((item) => item.id === classId);

  const student = students.find((item) => item.id === id);

  async function handleDeleteStudent() {
    if (!student) return;
    setDeleting(true);
    try {
      const db = getDb();
      const studentEnrollments = db
        .list('studentEnrollments')
        .filter((e) => e.studentId === student.id && !e.deleted);
      for (const e of studentEnrollments) {
        await db.repos.studentEnrollments.remove(e.id);
      }
      const studentLinks = db
        .list('studentGuardians')
        .filter((l) => l.studentId === student.id && !l.deleted);
      for (const l of studentLinks) {
        await db.repos.studentGuardians.remove(l.id);
      }
      await db.repos.students.remove(student.id);
      toast.success(t('common.savedLocally'));
      navigate('/students');
    } catch (err) {
      toast.error(errorMessage(err));
      setDeleting(false);
    }
  }

  const studentEnrollments = useMemo(
    () =>
      enrollments
        .filter((item) => item.studentId === id)
        .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt)),
    [enrollments, id],
  );
  const currentEnrollment = studentEnrollments.find(
    (item) => item.status === 'ACTIVE' && item.academicYearId === year?.id,
  );
  const guardianLinks = links
    .filter((item) => item.studentId === id)
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.priority - b.priority);

  /** Build a map of studentId -> enrollment so the class view can resolve class info. */
  const enrollmentMap = useMemo(() => {
    const map = new Map<string, EntityOf<'studentEnrollments'>>();
    enrollments.forEach((item) => map.set(item.studentId, item));
    return map;
  }, [enrollments]);

  /** All students enrolled in the selected class, used by the slide-in class view. */
  const enrolledStudents = useMemo(() => {
    if (!selected) return [];
    return students.filter((item) => enrollmentMap.get(item.id)?.classId === selected.id) || [];
  }, [students, enrollmentMap, selected]);

  /** Guardian links for the enrolled students, used by the class view badges. */
  const studentGuardianLinks = useMemo(() => {
    return links.filter((link) => enrolledStudents.some((s) => s.id === link.studentId));
  }, [links, enrolledStudents]);

  const allFiles = useCollection('files');
  const studentPhotoFile = useMemo(() => {
    return allFiles.find(
      (f) => f.ownerType === 'students' && f.ownerId === id && f.mimeType.startsWith('image/'),
    );
  }, [allFiles, id]);

  const [studentPhotoUrl, setStudentPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let url: string | null = null;
    if (studentPhotoFile) {
      fileObjectUrl(studentPhotoFile).then((res) => {
        if (active && res) {
          url = res;
          setStudentPhotoUrl(res);
        }
      });
    } else {
      setStudentPhotoUrl(null);
    }
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [studentPhotoFile]);

  if (!student) {
    return (
      <EmptyState
        title={t('errors.notFound')}
        action={
          <Button variant="outline" onClick={() => navigate('/students')}>
            <ArrowLeft className="size-4" />
            {t('nav.students')}
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/students">
            <ArrowLeft className="size-4" />
            {t('nav.students')}
          </Link>
        </Button>
      </div>
      <PageHeader
        title={student.khmerName}
        subtitle={`${student.studentCode} · ${student.englishName || ''}`}
        actions={
          <>
            <StatusBadge status={student.status} />
            {can('STUDENT_UPDATE') ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`/students/${student.id}/edit`)}
              >
                <Pencil className="size-4" />
                {t('common.edit')}
              </Button>
            ) : null}
            {can('STUDENT_UPDATE') && currentEnrollment ? (
              <Button variant="outline" size="sm" onClick={() => setTransferOpen(true)}>
                <CalendarDays className="size-4" />
                {t('students.transferClass')}
              </Button>
            ) : null}
            {can('STUDENT_DELETE') ? (
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="size-4" />
                {t('common.delete', 'Delete')}
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('common.overview')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4 rounded-lg border bg-muted/20 p-3 sm:p-4">
              <Avatar
                name={student.khmerName}
                src={studentPhotoUrl}
                className="size-16 shrink-0 rounded-lg text-lg ring-2 ring-primary/20 sm:size-20"
              />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-lg font-bold text-foreground">{student.khmerName}</h2>
                <p className="truncate text-sm text-muted-foreground">
                  {student.englishName ? `${student.englishName} · ` : ''}
                  <span className="font-mono">{student.studentCode}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary" className="text-xs">
                    {t(`genders.${student.gender}`)}
                  </Badge>
                  {currentEnrollment ? (
                    <Badge variant="outline" className="text-xs font-normal">
                      {gradeLabel(currentEnrollment.gradeNumber)}
                      {currentEnrollment.classId && classMap.get(currentEnrollment.classId)
                        ? ` · ${classLabel(classMap.get(currentEnrollment.classId)!)}`
                        : ''}
                    </Badge>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Info label={t('students.khmerName')} value={student.khmerName} />
              <Info label={t('students.englishName')} value={student.englishName || '—'} />
              <Info label={t('common.gender')} value={t(`genders.${student.gender}`)} />
              <Info
                label={t('students.dateOfBirth')}
                value={formatDate(student.dateOfBirth, language)}
              />
              <Info
                label={t('students.placeOfBirth')}
                value={
                  student.birthAddress &&
                  (student.birthAddress.provinceCode || student.birthAddress.districtCode)
                    ? formatAddress(student.birthAddress, language)
                    : student.placeOfBirth || '—'
                }
              />
              <Info label={t('students.nationality')} value={student.nationality || '—'} />
              <Info label={t('students.phone', 'Phone')} value={student.phoneNumber || '—'} />
              <Info label="Telegram" value={student.telegram || '—'} />
              <Info
                label={t('students.enrollmentDate')}
                value={formatDate(student.enrollmentDate, language)}
              />
              <Info
                label={t('students.currentGrade')}
                value={
                  currentEnrollment
                    ? `${gradeLabel(currentEnrollment.gradeNumber)}${
                        currentEnrollment.classId && classMap.get(currentEnrollment.classId)
                          ? ` · ${classLabel(classMap.get(currentEnrollment.classId)!)}`
                          : ''
                      }`
                    : t('students.noEnrollment')
                }
              />
              <div className="sm:col-span-2">
                <p className="text-xs font-medium text-muted-foreground">{t('common.address')}</p>
                <p className="mt-0.5 flex items-start gap-1.5 text-sm">
                  <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  {formatAddress(student.address, language)}
                </p>
              </div>
              {student.notes ? (
                <Info className="sm:col-span-2" label={t('common.notes')} value={student.notes} />
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{t('students.guardians')}</CardTitle>
            {can('GUARDIAN_CREATE') ? (
              <Button variant="outline" size="sm" onClick={() => setLinking(true)}>
                <Plus className="size-3.5" />
                {t('students.addGuardian')}
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2">
            {guardianLinks.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('students.noGuardians')}</p>
            ) : (
              guardianLinks.map((link) => {
                const guardian = guardianMap.get(link.guardianId);
                if (!guardian) return null;
                return (
                  <div key={link.id} className="rounded-md border p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{guardian.khmerName}</p>
                        <p className="text-xs text-muted-foreground">{guardian.englishName}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {can('GUARDIAN_UPDATE') ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={t('guardians.edit')}
                            onClick={() => setEditingGuardianId(guardian.id)}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        ) : null}
                        {link.isPrimary ? (
                          <Badge variant="default">{t('students.primary')}</Badge>
                        ) : null}
                        {link.isEmergency ? (
                          <Badge variant="warning">{t('students.emergency')}</Badge>
                        ) : null}
                      </div>
                    </div>
                    <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                      <Phone className="size-3" />
                      {guardian.phone}
                      {guardian.alternatePhone ? ` / ${guardian.alternatePhone}` : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t(`relationships.${link.relationship}`)} · {guardian.occupation || '—'}
                    </p>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('students.enrollmentHistory')}</CardTitle>
          </CardHeader>
          <CardContent>
            {studentEnrollments.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('students.noEnrollment')}</p>
            ) : (
              <ul className="space-y-2">
                {studentEnrollments.map((enrollment) => {
                  const schoolClass = enrollment.classId ? classMap.get(enrollment.classId) : null;
                  return (
                    <li
                      key={enrollment.id}
                      className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">
                          {gradeLabel(enrollment.gradeNumber)}
                          {schoolClass ? ` · ${classLabel(schoolClass)}` : ''}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {formatDate(enrollment.enrolledAt, language)}
                          {enrollment.endedAt
                            ? ` – ${formatDate(enrollment.endedAt, language)}`
                            : ''}
                        </span>
                      </span>
                      <StatusBadge status={enrollment.status} />
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="size-4" />
              {t('students.documents')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {can('STUDENT_VIEW') || can('FILE_UPLOAD') ? (
              <FileUpload
                ownerType="students"
                ownerId={student.id}
                label={t('common.uploadFile')}
                readOnly={!can('FILE_UPLOAD')}
              />
            ) : (
              <p className="text-sm text-muted-foreground">{t('files.noFiles')}</p>
            )}
          </CardContent>
        </Card>
      </div>
      <Dialog
        open={Boolean(editingGuardian)}
        onOpenChange={(open) => !open && setEditingGuardianId(null)}
      >
        {editingGuardian ? (
          <DialogContent wide>
            <DialogHeader>
              <DialogTitle>{t('guardians.edit')}</DialogTitle>
            </DialogHeader>
            <GuardianInformationForm
              guardian={editingGuardian}
              onClose={() => setEditingGuardianId(null)}
            />
          </DialogContent>
        ) : null}
      </Dialog>
      <Dialog open={linking} onOpenChange={setLinking}>
        {linking ? (
          <GuardianLinkDialog studentId={student.id} onClose={() => setLinking(false)} />
        ) : null}
      </Dialog>
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        {transferOpen && currentEnrollment ? (
          <TransferDialog
            enrollment={currentEnrollment}
            classes={classes.filter(
              (item) => item.academicYearId === currentEnrollment.academicYearId,
            )}
            onClose={() => setTransferOpen(false)}
          />
        ) : null}
      </Dialog>
      <Dialog open={deleteOpen} onOpenChange={(val) => !val && setDeleteOpen(false)}>
        {deleteOpen ? (
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="size-5" />
                <span>{t('students.deleteTitle', 'Delete Student')}</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2 text-sm">
              <p>
                {t('students.deleteConfirm', 'Are you sure you want to delete')}{' '}
                <span className="font-semibold">{student.khmerName}</span>
                {student.studentCode ? ` (${student.studentCode})` : ''}?
              </p>
              <p className="text-xs text-muted-foreground">
                {t(
                  'students.deleteWarning',
                  'This will remove the student, class enrollments, and guardian links from active listings.',
                )}
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleting}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                onClick={() => void handleDeleteStudent()}
                loading={deleting}
              >
                <Trash2 className="size-4" />
                {t('common.delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
      {/* Slide-in class detail view: list of students in the class with search. */}
      {selected ? (
        <>
          <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-sm p-0 sm:p-4 animate-in-up">
            <div className="flex h-full w-full max-w-md flex-col bg-card shadow-2xl animate-scale-in">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h2 className="text-sm font-semibold">
                  {t('students.viewClass', { grade: selected.gradeNumber, label: selected.label })}
                </h2>
                <button
                  type="button"
                  onClick={() => setClassId('')}
                  className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted"
                  aria-label={t('common.close')}
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="flex flex-1 flex-col overflow-y-auto px-4 py-3">
                <div className="mb-3 flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder={t('common.searchPlaceholder')}
                      className="pl-8"
                      value={classSearch}
                      onChange={(e) => setClassSearch(e.target.value)}
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setClassSearch('');
                      window.location.href = `/students?class=${selected.id}`;
                    }}
                  >
                    {t('students.viewStudents')}
                  </Button>
                </div>
                <div className="space-y-1">
                  {enrolledStudents
                    .filter(
                      (s) =>
                        classSearch.trim() === '' ||
                        s.khmerName.toLowerCase().includes(classSearch.toLowerCase()) ||
                        (s.englishName || '').toLowerCase().includes(classSearch.toLowerCase()),
                    )
                    .map((student) => {
                      const enrollment = enrollmentMap.get(student.id);
                      const enrolledClass = enrollment?.classId
                        ? classMap.get(enrollment.classId)
                        : null;
                      const link = studentGuardianLinks.find((l) => l.studentId === student.id);
                      return (
                        <button
                          key={student.id}
                          type="button"
                          onClick={() => {
                            setClassId('');
                            void (window.location.href = `/students/${student.id}`);
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-all duration-150 hover:bg-primary/5 hover:translate-x-1"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {student.khmerName}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {student.englishName || '—'} ·{' '}
                              {gradeLabel(enrollmentMap.get(student.id)?.gradeNumber ?? 0)}
                              {enrolledClass ? ` · ${enrolledClass!.label}` : ''}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-1.5">
                            {link?.isPrimary ? (
                              <Badge variant="default">{t('students.primary')}</Badge>
                            ) : null}
                            {link?.isEmergency ? (
                              <Badge variant="warning">{t('students.emergency')}</Badge>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  {enrolledStudents.filter(
                    (s) =>
                      classSearch.trim() === '' ||
                      s.khmerName.toLowerCase().includes(classSearch.toLowerCase()) ||
                      (s.englishName || '').toLowerCase().includes(classSearch.toLowerCase()),
                  ).length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      {t('students.noStudentsInClass')}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}{' '}
    </div>
  );
}

function Info({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={className}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm">{value}</p>
    </div>
  );
}

function TransferDialog({
  enrollment,
  classes,
  onClose,
}: {
  enrollment: EntityOf<'studentEnrollments'>;
  classes: EntityOf<'classes'>[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [classId, setClassId] = useState(enrollment.classId ?? '');
  const [busy, setBusy] = useState(false);
  const selected = classes.find((item) => item.id === classId);

  async function submit() {
    setBusy(true);
    try {
      const db = getDb();
      await db.repos.studentEnrollments.update(enrollment.id, {
        classId: classId || null,
        gradeNumber: selected?.gradeNumber ?? enrollment.gradeNumber,
      });
      toast.success(t('students.transferSuccess'));
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{t('students.transferClass')}</DialogTitle>
      </DialogHeader>
      <p className="mb-2 text-sm text-muted-foreground">{t('students.transferHint')}</p>
      <Select value={classId} onValueChange={setClassId}>
        <SelectTrigger>
          <SelectValue placeholder={t('classes.title')} />
        </SelectTrigger>
        <SelectContent>
          {classes.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {gradeLabel(item.gradeNumber)} · {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button onClick={submit} loading={busy} disabled={!classId}>
          {t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
