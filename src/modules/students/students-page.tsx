import { gradeLabel, classLabel } from '@/lib/school-labels';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { Archive, Eye, FileDown, FileSpreadsheet, MoreHorizontal, Pencil, Plus, Trash2, Upload, UploadCloud, AlertTriangle } from 'lucide-react';
import { toast } from '@/lib/toast';
import { ArchiveDialog } from '@/components/data/archive-dialog';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { StatusBadge } from '@/components/data/status-badge';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useClassesForYear, useCollection, useSelectedAcademicYear, useStudentRows, useTeacherScope, type StudentRow } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import {
  exportStudentsXlsx,
  saveExportToDrive,
  prepareOfficialStudentRosters,
  exportOfficialRosterXlsx,
  exportOfficialRosterCsv,
  buildExportFileName,
} from '@/services/exports/export';
import { GRADES, SCHOOL_LEVELS, schoolLevelForGrade, schoolLevelLabelKey } from '@/lib/constants';
import { errorMessage } from '@/lib/utils';
import { StudentImportDialog } from './student-import-dialog';
import type { EntityOf } from '@/types/domain';

export function StudentsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const year = useSelectedAcademicYear();
  const rows = useStudentRows(year?.id);
  const classes = useClassesForYear(year?.id);
  const allStudents = useCollection('students');
  const { can } = usePermissions();

  const [levelFilter, setLevelFilter] = useState('ALL');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [archiveTarget, setArchiveTarget] = useState<EntityOf<'students'> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EntityOf<'students'> | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const { assignedClassIds } = useTeacherScope();

  async function handleDeleteStudent(target: EntityOf<'students'>) {
    setDeletingBusy(true);
    try {
      const db = getDb();
      const enrollments = db
        .list('studentEnrollments')
        .filter((e) => e.studentId === target.id && !e.deleted);
      for (const e of enrollments) {
        await db.repos.studentEnrollments.remove(e.id);
      }
      const links = db
        .list('studentGuardians')
        .filter((l) => l.studentId === target.id && !l.deleted);
      for (const l of links) {
        await db.repos.studentGuardians.remove(l.id);
      }
      await db.repos.students.remove(target.id);
      toast.success(t('common.savedLocally'));
      setDeleteTarget(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeletingBusy(false);
    }
  }

  const availableClasses = useMemo(() => {
    if (!assignedClassIds) return classes;
    return classes.filter((c) => assignedClassIds.has(c.id));
  }, [classes, assignedClassIds]);

  async function handleExport(target: 'official-xlsx' | 'official-csv' | 'full-xlsx' | 'drive') {
    setExporting(true);
    try {
      const db = getDb();
      const activeGrade = gradeFilter === 'ALL' ? null : Number(gradeFilter);
      const activeClass = classFilter === 'ALL' ? null : classFilter;
      const selectedClassObj = activeClass ? classes.find((c) => c.id === activeClass) : null;
      const classLbl = selectedClassObj ? classLabel(selectedClassObj, i18n.language) : null;

      const fileName = buildExportFileName({
        reportType: 'roster',
        academicYearLabel: year?.label,
        gradeNumber: activeGrade,
        classLabel: classLbl,
        language: i18n.language === 'km' ? 'km' : 'en',
      });

      if (target === 'official-xlsx') {
        const rosters = prepareOfficialStudentRosters(db, {
          academicYearId: year?.id,
          gradeNumber: activeGrade,
          classId: activeClass,
        });
        exportOfficialRosterXlsx(rosters, fileName);
        toast.success(t('reports.exported'));
      } else if (target === 'official-csv') {
        const rosters = prepareOfficialStudentRosters(db, {
          academicYearId: year?.id,
          gradeNumber: activeGrade,
          classId: activeClass,
        });
        exportOfficialRosterCsv(rosters, fileName);
        toast.success(t('reports.exported'));
      } else if (target === 'full-xlsx') {
        exportStudentsXlsx(db, { autoDownload: true });
        toast.success(t('reports.exported'));
      } else if (target === 'drive') {
        const rosters = prepareOfficialStudentRosters(db, {
          academicYearId: year?.id,
          gradeNumber: activeGrade,
          classId: activeClass,
        });
        const res = exportOfficialRosterXlsx(rosters, fileName, { autoDownload: false });
        await saveExportToDrive(
          'attachments',
          res.fileName,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          res.uint8Array,
        );
        toast.success(t('reports.exported') + ' (Google Drive / attachments)');
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  const filtered = useMemo(() => {
    return rows.filter((row) => {
      if (row.student.deleted) return false;
      if (statusFilter === 'ALL' && row.student.status === 'ARCHIVED') return false;
      if (assignedClassIds && (!row.enrollment?.classId || !assignedClassIds.has(row.enrollment.classId))) {
        return false;
      }
      if (levelFilter !== 'ALL' && schoolLevelForGrade(row.enrollment?.gradeNumber ?? 0) !== levelFilter) return false;
      if (gradeFilter !== 'ALL' && row.enrollment?.gradeNumber !== Number(gradeFilter)) return false;
      if (classFilter !== 'ALL' && row.enrollment?.classId !== classFilter) return false;
      if (statusFilter !== 'ALL' && row.student.status !== statusFilter) return false;
      return true;
    });
  }, [rows, assignedClassIds, levelFilter, gradeFilter, classFilter, statusFilter]);

  const columns = useMemo<ColumnDef<StudentRow, unknown>[]>(
    () => [
      {
        id: 'student',
        header: t('common.name'),
        accessorFn: (row) => `${row.student.khmerName} ${row.student.englishName}`,
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="truncate font-medium">{row.original.student.khmerName}</p>
            <p className="truncate text-xs text-muted-foreground">
              {row.original.student.englishName || '—'}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'student.studentCode',
        header: t('students.code'),
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.student.studentCode}</span>,
      },
      {
        id: 'gender',
        header: t('common.gender'),
        accessorFn: (row) => row.student.gender,
        cell: ({ row }) => t(`genders.${row.original.student.gender}`),
      },
      {
        id: 'grade',
        header: t('students.currentGrade'),
        accessorFn: (row) => row.enrollment?.gradeNumber,
        cell: ({ row }) =>
          row.original.enrollment ? (
            <Badge variant="secondary">
              {gradeLabel(row.original.enrollment.gradeNumber)}
            </Badge>
          ) : (
            <span className="text-xs text-muted-foreground">{t('students.noEnrollment')}</span>
          ),
      },
      {
        id: 'class',
        header: t('students.currentClass'),
        accessorFn: (row) => row.schoolClass?.label,
        cell: ({ row }) =>
          row.original.schoolClass ? (
            classLabel(row.original.schoolClass)
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          ),
      },
      {
        id: 'guardian',
        header: t('guardians.title'),
        accessorFn: (row) => row.primaryGuardian?.khmerName,
        cell: ({ row }) =>
          row.original.primaryGuardian ? (
            <div className="min-w-0">
              <p className="truncate text-sm">{row.original.primaryGuardian.khmerName}</p>
              <p className="truncate text-xs text-muted-foreground">
                {row.original.primaryGuardian.phone}
              </p>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">{t('students.noGuardians')}</span>
          ),
      },
      {
        id: 'status',
        header: t('common.status'),
        accessorFn: (row) => row.student.status,
        cell: ({ row }) => <StatusBadge status={row.original.student.status} />,
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={(event) => event.stopPropagation()}
                aria-label={t('common.actions')}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
              <DropdownMenuItem onClick={() => navigate(`/students/${row.original.student.id}`)}>
                <Eye className="size-4" />
                {t('common.view')}
              </DropdownMenuItem>
              {can('STUDENT_UPDATE') ? (
                <DropdownMenuItem onClick={() => navigate(`/students/${row.original.student.id}/edit`)}>
                  <Pencil className="size-4" />
                  {t('common.edit')}
                </DropdownMenuItem>
              ) : null}
              {can('STUDENT_ARCHIVE') ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-muted-foreground"
                    onClick={() => setArchiveTarget(row.original.student)}
                  >
                    <Archive className="size-4" />
                    {t('students.archive')}
                  </DropdownMenuItem>
                </>
              ) : null}
              {can('STUDENT_DELETE') ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => setDeleteTarget(row.original.student)}
                  >
                    <Trash2 className="size-4" />
                    {t('common.delete', 'Delete')}
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    [t, navigate, can],
  );

  const archivedCount = allStudents.filter((s) => !s.deleted && s.status === 'ARCHIVED').length;

  return (
    <div>
      <PageHeader
        title={t('students.title')}
        subtitle={`${t('students.subtitle')} · ${year?.label ?? ''}`}
        actions={
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" loading={exporting}>
                  <FileSpreadsheet className="size-4" />
                  {t('common.export')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => void handleExport('official-xlsx')}>
                  <FileSpreadsheet className="size-4" />
                  {t('reports.exportOfficialRosterXlsx', 'បញ្ជីផ្លូវការ Don Bosco (.xlsx)')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleExport('official-csv')}>
                  <FileDown className="size-4" />
                  {t('reports.exportOfficialRosterCsv', 'បញ្ជីផ្លូវការ Don Bosco (.csv)')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void handleExport('full-xlsx')}>
                  <FileSpreadsheet className="size-4" />
                  {t('reports.exportFullXlsx', 'ទិន្នន័យសិស្សលម្អិត (.xlsx)')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleExport('drive')}>
                  <UploadCloud className="size-4" />
                  {t('sync.saveToDrive', 'រក្សាទុកក្នុង Google Drive')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {can('STUDENT_CREATE') ? (
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload className="size-4" />
                Import
              </Button>
            ) : null}
            {can('STUDENT_CREATE') ? (
              <Button onClick={() => navigate('/students/new')}>
                <Plus className="size-4" />
                {t('students.add')}
              </Button>
            ) : null}
          </div>
        }
      />

      <StudentImportDialog open={importOpen} onOpenChange={setImportOpen} />

      <DataTable
        data={filtered}
        columns={columns}
        onRowClick={(row) => navigate(`/students/${row.student.id}`)}
        getRowId={(row) => row.student.id}
        searchPlaceholder={t('students.searchPlaceholder')}
        emptyTitle={t('students.noStudents')}
        emptyDescription={t('students.noStudentsHint')}
        toolbar={
          <>
            <Select value={levelFilter} onValueChange={(value) => { setLevelFilter(value); setGradeFilter('ALL'); setClassFilter('ALL'); }}>
              <SelectTrigger className="w-[132px]" aria-label={t('students.filterSchoolLevel')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('students.filterSchoolLevel')}</SelectItem>
                {SCHOOL_LEVELS.map((level) => (
                  <SelectItem key={level} value={level}>
                    {t(schoolLevelLabelKey(level))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={gradeFilter} onValueChange={(value) => { setGradeFilter(value); setClassFilter('ALL'); }}>
              <SelectTrigger className="w-[132px]" aria-label={t('students.filterGrade')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('students.filterGrade')}</SelectItem>
                {GRADES
                  .filter((grade) => levelFilter === 'ALL' || schoolLevelForGrade(grade) === levelFilter)
                  .map((grade) => (
                    <SelectItem key={grade} value={String(grade)}>
                      {gradeLabel(grade)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <Select value={classFilter} onValueChange={setClassFilter}>
              <SelectTrigger className="w-[132px]" aria-label={t('students.filterClass')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('students.filterClass')}</SelectItem>
                {availableClasses
                  .filter((item) => gradeFilter === 'ALL' || item.gradeNumber === Number(gradeFilter))
                  .map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {classLabel(item)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[132px]" aria-label={t('students.filterStatus')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('students.filterStatus')}</SelectItem>
                {['ACTIVE', 'TRANSFERRED', 'GRADUATED', 'WITHDRAWN', 'ARCHIVED'].map((status) => (
                  <SelectItem key={status} value={status}>
                    {t(`status.${status}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="ml-auto text-xs text-muted-foreground">
              {t('students.total', { count: filtered.length })}
              {archivedCount > 0 ? ` · ${archivedCount} ${t('students.archived')}` : ''}
            </span>
          </>
        }
      />

      {archiveTarget ? (
        <ArchiveDialog
          student={archiveTarget}
          onClose={() => setArchiveTarget(null)}
        />
      ) : null}

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(val) => !val && setDeleteTarget(null)}>
        {deleteTarget ? (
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
                <span className="font-semibold">{deleteTarget.khmerName}</span>
                {deleteTarget.studentCode ? ` (${deleteTarget.studentCode})` : ''}?
              </p>
              <p className="text-xs text-muted-foreground">
                {t(
                  'students.deleteWarning',
                  'This will remove the student, class enrollments, and guardian links from active listings.',
                )}
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deletingBusy}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                onClick={() => void handleDeleteStudent(deleteTarget)}
                loading={deletingBusy}
              >
                <Trash2 className="size-4" />
                {t('common.delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}


