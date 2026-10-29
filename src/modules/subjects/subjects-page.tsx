import { gradeLabel } from '@/lib/school-labels';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge, Checkbox, Switch } from '@/components/ui/primitives';
import { Field, FormGrid } from '@/components/forms/field';
import { useCollection } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import { GRADES } from '@/lib/constants';
import { errorMessage } from '@/lib/utils';
import type { EntityOf } from '@/types/domain';

export function SubjectsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const subjects = useCollection('subjects');
  const teachers = useCollection('teachers');
  const assignments = useCollection('teachingAssignments');
  const scheduleEntries = useCollection('scheduleEntries');
  const examinationScores = useCollection('examinationScores');
  const { can } = usePermissions();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EntityOf<'subjects'> | null>(null);
  const [deleting, setDeleting] = useState<EntityOf<'subjects'> | null>(null);
  const [busy, setBusy] = useState(false);

  // Compute dependencies for a subject
  const subjectDependencies = useMemo(() => {
    if (!deleting) return null;
    const tch = teachers.filter((tItem) => tItem.subjectIds.includes(deleting.id));
    const asg = assignments.filter((a) => a.subjectId === deleting.id && !a.deleted);
    const sch = scheduleEntries.filter((s) => s.subjectId === deleting.id && !s.deleted);
    const sc = examinationScores.filter((e) => e.subjectId === deleting.id && !e.deleted);
    return {
      teachers: tch,
      assignments: asg,
      schedules: sch,
      scores: sc,
      total: tch.length + asg.length + sch.length + sc.length,
    };
  }, [deleting, teachers, assignments, scheduleEntries, examinationScores]);

  async function handleDeleteSubject() {
    if (!deleting || (subjectDependencies && subjectDependencies.total > 0)) return;
    setBusy(true);
    try {
      const db = getDb();
      await db.repos.subjects.remove(deleting.id);
      toast.success(t('common.savedLocally'));
      setDeleting(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const columns = useMemo<ColumnDef<EntityOf<'subjects'>, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('common.name'),
        accessorFn: (subject) => `${subject.nameKm} ${subject.nameEn}`,
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{language === 'km' ? row.original.nameKm : row.original.nameEn}</p>
            <p className="text-xs text-muted-foreground">
              {language === 'km' ? row.original.nameEn : row.original.nameKm}
            </p>
          </div>
        ),
      },
      { accessorKey: 'code', header: t('common.code') },
      {
        id: 'grades',
        header: t('subjects.applicableGrades'),
        accessorFn: (subject) => subject.gradeNumbers.join(','),
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            {row.original.gradeNumbers.slice(0, 6).map((grade) => (
              <Badge key={grade} variant="secondary">
                {gradeLabel(grade)}
              </Badge>
            ))}
            {row.original.gradeNumbers.length > 6 ? (
              <Badge variant="muted">+{row.original.gradeNumbers.length - 6}</Badge>
            ) : null}
          </div>
        ),
      },
      {
        id: 'teachers',
        header: t('permissions.groups.teachers'),
        accessorFn: (subject) => teachers.filter((teacher) => teacher.subjectIds.includes(subject.id)).length,
        cell: ({ row }) => (
          <span className="text-sm">
            {t('subjects.teacherCount', {
              count: teachers.filter((teacher) => teacher.subjectIds.includes(row.original.id)).length,
            })}
          </span>
        ),
      },
      {
        id: 'active',
        header: t('common.status'),
        accessorFn: (subject) => subject.active,
        cell: ({ row }) => (
          <Badge variant={row.original.active ? 'success' : 'muted'}>
            {row.original.active ? t('subjects.active') : t('subjects.inactive')}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            {can('SUBJECT_UPDATE') ? (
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
            {can('SUBJECT_DELETE') ? (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setDeleting(row.original)}
                className="text-muted-foreground hover:text-destructive"
                aria-label={t('common.delete')}
              >
                <Trash2 className="size-4" />
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [t, language, teachers, can],
  );

  return (
    <div>
      <PageHeader
        title={t('subjects.title')}
        subtitle={t('subjects.subtitle')}
        actions={
          can('SUBJECT_CREATE') ? (
            <Button onClick={() => { setEditing(null); setOpen(true); }}>
              <Plus className="size-4" />
              {t('subjects.add')}
            </Button>
          ) : null
        }
      />
      <DataTable
        data={subjects}
        columns={columns}
        getRowId={(subject) => subject.id}
        searchPlaceholder={t('common.searchPlaceholder')}
        emptyTitle={t('common.noData')}
        emptyDescription={t('subjects.seedNote')}
      />
      <p className="mt-3 text-xs text-muted-foreground">{t('subjects.seedNote')}</p>
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? <SubjectForm subject={editing} onClose={() => { setOpen(false); setEditing(null); }} /> : null}
      </Dialog>

      <Dialog open={Boolean(deleting)} onOpenChange={(val) => !val && setDeleting(null)}>
        {deleting ? (
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="size-5" />
                <span>{t('subjects.deleteTitle') || 'Delete Subject'}</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2 text-sm">
              <p>
                {t('subjects.deleteConfirm') || 'Are you sure you want to delete'}{' '}
                <span className="font-semibold">{language === 'km' ? deleting.nameKm : deleting.nameEn}</span> ({deleting.code})?
              </p>

              {subjectDependencies && subjectDependencies.total > 0 ? (
                <div className="rounded-lg bg-destructive/10 p-3 text-destructive space-y-1 text-xs">
                  <p className="font-semibold">
                    {t('subjects.hasDependencies') || 'Cannot delete: this subject has active dependencies in the school:'}
                  </p>
                  <ul className="list-disc list-inside space-y-0.5">
                    {subjectDependencies.teachers.length > 0 ? (
                      <li>{subjectDependencies.teachers.length} {t('subjects.teachersTeaching') || 'teachers teaching this subject'}</li>
                    ) : null}
                    {subjectDependencies.assignments.length > 0 ? (
                      <li>{subjectDependencies.assignments.length} {t('subjects.assignmentsActive') || 'class teaching assignments'}</li>
                    ) : null}
                    {subjectDependencies.schedules.length > 0 ? (
                      <li>{subjectDependencies.schedules.length} {t('subjects.scheduleEntries') || 'schedule timetable periods'}</li>
                    ) : null}
                    {subjectDependencies.scores.length > 0 ? (
                      <li>{subjectDependencies.scores.length} {t('subjects.examScores') || 'examination score records'}</li>
                    ) : null}
                  </ul>
                  <p className="mt-2 text-muted-foreground">
                    {t('subjects.clearDependenciesFirst') || 'Please reassign or delete these dependencies first before deleting this subject.'}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t('subjects.noDependencies') || 'This subject has no associated teachers, classes, or records and can be safely deleted.'}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleting(null)} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                onClick={() => void handleDeleteSubject()}
                loading={busy}
                disabled={Boolean(subjectDependencies && subjectDependencies.total > 0)}
              >
                {t('common.delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function SubjectForm({ subject, onClose }: { subject: EntityOf<'subjects'> | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    code: subject?.code ?? '',
    nameKm: subject?.nameKm ?? '',
    nameEn: subject?.nameEn ?? '',
    description: subject?.description ?? '',
    gradeNumbers: subject?.gradeNumbers ?? [...GRADES],
    active: subject?.active ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      const payload = {
        code: form.code.trim() || `SUB-${db.list('subjects').length + 1}`,
        nameKm: form.nameKm,
        nameEn: form.nameEn,
        description: form.description,
        gradeNumbers: [...form.gradeNumbers].sort((a, b) => a - b),
        active: form.active,
      };
      if (subject) await db.repos.subjects.update(subject.id, payload);
      else await db.repos.subjects.create(payload);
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
        <DialogTitle>{subject ? t('subjects.edit') : t('subjects.add')}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4">
        <FormGrid>
          <Field label={t('common.code')}>
            <Input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} />
          </Field>
          <Field label={t('common.status')}>
            <div className="flex h-9 items-center gap-2">
              <Switch checked={form.active} onCheckedChange={(checked) => setForm({ ...form, active: checked })} />
              <span className="text-sm">{form.active ? t('subjects.active') : t('subjects.inactive')}</span>
            </div>
          </Field>
          <Field label={t('subjects.nameKm')} required>
            <Input value={form.nameKm} onChange={(event) => setForm({ ...form, nameKm: event.target.value })} />
          </Field>
          <Field label={t('subjects.nameEn')} required>
            <Input value={form.nameEn} onChange={(event) => setForm({ ...form, nameEn: event.target.value })} />
          </Field>
        </FormGrid>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('subjects.applicableGrades')}</p>
          <div className="grid grid-cols-4 gap-1 rounded-md border p-2 sm:grid-cols-6">
            {GRADES.map((grade) => (
              <label key={grade} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={form.gradeNumbers.includes(grade)}
                  onCheckedChange={(checked) =>
                    setForm({
                      ...form,
                      gradeNumbers: checked
                        ? [...form.gradeNumbers, grade]
                        : form.gradeNumbers.filter((value) => value !== grade),
                    })
                  }
                />
                {gradeLabel(grade)}
              </label>
            ))}
          </div>
        </div>
        <Field label={t('subjects.description')}>
          <Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={2} />
        </Field>
        {error ? <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button
          onClick={submit}
          loading={busy}
          disabled={!form.nameKm.trim() || !form.nameEn.trim() || form.gradeNumbers.length === 0}
        >
          {t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
