import { gradeLabel } from '@/lib/school-labels';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Search, UserMinus, UserPlus, Users } from 'lucide-react';
import { toast } from '@/lib/toast';
import { EmptyState } from '@/components/feedback/empty-state';
import { StatusBadge } from '@/components/data/status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePermissions } from '@/hooks/use-permissions';
import { useSelectedAcademicYear, useStudentRows } from '@/hooks/use-data';
import { getDb } from '@/services/runtime';
import { errorMessage } from '@/lib/utils';

export function ClassRosterView({
  classId,
  classLabel,
  classGrade,
}: {
  classId: string;
  classLabel: string;
  classGrade: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const year = useSelectedAcademicYear();
  const allRows = useStudentRows(year?.id);
  const { can } = usePermissions();
  const [search, setSearch] = useState('');
  const [assignOpen, setAssignOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Students currently in this class
  const classStudents = useMemo(() => {
    return allRows.filter((row) => row.enrollment?.classId === classId);
  }, [allRows, classId]);

  // Students in the same grade who are not yet in this class
  const unassignedStudents = useMemo(() => {
    return allRows.filter(
      (row) =>
        row.enrollment?.gradeNumber === classGrade &&
        row.enrollment?.classId !== classId &&
        row.student.status === 'ACTIVE',
    );
  }, [allRows, classGrade, classId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter((item) => {
      const khmer = (item.student.khmerName ?? '').toLowerCase();
      const english = (item.student.englishName ?? '').toLowerCase();
      const code = (item.student.studentCode ?? '').toLowerCase();
      return khmer.includes(q) || english.includes(q) || code.includes(q);
    });
  }, [classStudents, search]);

  async function assignStudent(_studentId: string, enrollmentId?: string) {
    if (!enrollmentId) return;
    setBusy(true);
    try {
      const db = getDb();
      await db.repos.studentEnrollments.update(enrollmentId, { classId });
      toast.success(t('common.savedLocally'));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function removeStudent(enrollmentId?: string) {
    if (!enrollmentId) return;
    setBusy(true);
    try {
      const db = getDb();
      await db.repos.studentEnrollments.update(enrollmentId, { classId: null });
      toast.success(t('common.savedLocally'));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <h3 className="text-base font-semibold">{`${gradeLabel(classGrade)} · ${classLabel}`}</h3>
          <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            {classStudents.length} {t('students.total', { count: classStudents.length })}
          </span>
        </div>
        {can('CLASS_UPDATE') ? (
          <Button size="sm" onClick={() => setAssignOpen(true)} className="gap-1.5">
            <UserPlus className="size-4" />
            <span>{t('classes.assignStudents') || 'Assign Students'}</span>
          </Button>
        ) : null}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('common.searchPlaceholder')}
          className="w-full rounded-xl border border-input/70 bg-card py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/10"
        />
      </div>

      {classStudents.length === 0 ? (
        <EmptyState
          icon={<Users className="size-6" />}
          title={t('students.noStudents')}
          description={t('students.noStudentsHint')}
        />
      ) : (
        <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1 scrollbar-thin">
          {filtered.map(({ student, enrollment, primaryGuardian }) => (
            <div
              key={student.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-border/40 bg-card px-3 py-2 transition-colors hover:bg-accent/5"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                  {(student.khmerName ?? '?')[0]?.toUpperCase() ?? '?'}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{student.khmerName}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {student.englishName || '—'} ·{' '}
                    <span className="font-mono">{student.studentCode}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {primaryGuardian ? (
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    {primaryGuardian.khmerName} ({primaryGuardian.phone})
                  </span>
                ) : null}
                <StatusBadge status={student.status} />
                {can('CLASS_UPDATE') && enrollment ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => void removeStudent(enrollment.id)}
                    title={t('common.remove') || 'Remove from class'}
                    disabled={busy}
                  >
                    <UserMinus className="size-4" />
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Assign Students Dialog */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {t('classes.assignStudents') || 'Assign Students to'}{' '}
              {`${gradeLabel(classGrade)} · ${classLabel}`}
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            {t('classes.assignStudentsHint') ||
              'Select students enrolled in this grade to assign them to this class.'}
          </p>
          <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1 scrollbar-thin">
            {unassignedStudents.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t('classes.noUnassignedStudents') || 'No unassigned students found in this grade.'}
              </p>
            ) : (
              unassignedStudents.map(({ student, enrollment }) => (
                <div
                  key={student.id}
                  className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{student.khmerName}</p>
                    <p className="text-xs text-muted-foreground">
                      {student.englishName || '—'} · {student.studentCode}
                      {enrollment?.classId ? (
                        <span className="ml-2 text-warning">
                          ({t('classes.assignedToOtherClass') || 'Already in another class'})
                        </span>
                      ) : (
                        <span className="ml-2 text-muted-foreground">
                          ({t('classes.unassigned') || 'Unassigned'})
                        </span>
                      )}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void assignStudent(student.id, enrollment?.id)}
                    disabled={busy}
                    className="gap-1"
                  >
                    <Plus className="size-3.5" />
                    <span>{t('classes.assign') || 'Assign'}</span>
                  </Button>
                </div>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignOpen(false)}>
              {t('common.done') || 'Done'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
