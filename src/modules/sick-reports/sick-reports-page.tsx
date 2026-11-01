import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Check,
  Pencil,
  Plus,
  Stethoscope,
  X,
  Phone,
  Users,
  AlertTriangle,
  FileSpreadsheet,
  FileDown,
  UploadCloud,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  prepareOfficialSickRosters,
  exportOfficialRosterXlsx,
  exportOfficialRosterCsv,
  saveExportToDrive,
  buildExportFileName,
} from '@/services/exports/export';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { StatusBadge } from '@/components/data/status-badge';
import { Button } from '@/components/ui/button';
import { Textarea, Label } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge, Checkbox } from '@/components/ui/primitives';
import { Field, FormGrid } from '@/components/forms/field';
import { FileUpload } from '@/components/files/file-upload';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import {
  useCollection,
  useStudentRows,
  useSchool,
  useClassesForYear,
  useSelectedAcademicYear,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import { applySickReportAttendance } from '@/services/attendance-integration';
import { countSchoolDays } from '@/services/db/rules';
import { formatDate } from '@/lib/date';
import { classLabel, gradeLabel } from '@/lib/school-labels';
import {
  GRADES,
  SCHOOL_LEVELS,
  SCHOOL_LEVEL_GRADES,
  schoolLevelLabelKey,
  type SchoolLevel,
} from '@/lib/constants';
import { errorMessage } from '@/lib/utils';
import type { EntityOf } from '@/types/domain';

export function SickReportsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith('km') ? 'km' : 'en';
  const reports = useCollection('sickReports');
  const year = useSelectedAcademicYear();
  const classes = useClassesForYear(year?.id);
  const rows = useStudentRows(year?.id);
  const events = useCollection('calendarEvents');
  const school = useSchool();
  const { can } = usePermissions();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EntityOf<'sickReports'> | null>(null);
  const [approving, setApproving] = useState<EntityOf<'sickReports'> | null>(null);
  const [approvalNote, setApprovalNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [filterLevel, setFilterLevel] = useState<SchoolLevel | 'ALL'>('ALL');
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [filterClassId, setFilterClassId] = useState<string>('ALL');

  const availableGrades = useMemo(() => {
    if (filterLevel === 'ALL') return GRADES;
    return SCHOOL_LEVEL_GRADES[filterLevel];
  }, [filterLevel]);

  const availableClasses = useMemo(() => {
    return classes.filter((c) => {
      if (filterLevel !== 'ALL' && !SCHOOL_LEVEL_GRADES[filterLevel].includes(c.gradeNumber)) {
        return false;
      }
      if (filterGrade !== 'ALL' && c.gradeNumber !== Number(filterGrade)) {
        return false;
      }
      return true;
    });
  }, [classes, filterLevel, filterGrade]);

  const filteredReports = useMemo(() => {
    const studentRowMap = new Map(rows.map((row) => [row.student.id, row]));
    return reports.filter((report) => {
      if (report.deleted) return false;
      const sRow = studentRowMap.get(report.studentId);
      const grade = sRow?.enrollment?.gradeNumber;
      const clsId = sRow?.schoolClass?.id;

      if (filterLevel !== 'ALL') {
        const allowedGrades = SCHOOL_LEVEL_GRADES[filterLevel];
        if (grade == null || !allowedGrades.includes(grade)) return false;
      }
      if (filterGrade !== 'ALL') {
        if (grade !== Number(filterGrade)) return false;
      }
      if (filterClassId !== 'ALL') {
        if (clsId !== filterClassId) return false;
      }
      return true;
    });
  }, [reports, rows, filterLevel, filterGrade, filterClassId]);

  async function handleExport(format: 'xlsx' | 'csv' | 'drive') {
    setExporting(true);
    try {
      const db = getDb();
      const rosters = prepareOfficialSickRosters(db, {
        academicYearId: year?.id,
        schoolLevel: filterLevel === 'ALL' ? null : filterLevel,
        gradeNumber: filterGrade === 'ALL' ? null : Number(filterGrade),
        classId: filterClassId === 'ALL' ? null : filterClassId,
        language,
      });
      const selectedClassObj = filterClassId !== 'ALL' ? classes.find((c) => c.id === filterClassId) : null;
      const classLbl = selectedClassObj ? classLabel(selectedClassObj, language) : null;
      const fileName = buildExportFileName({
        reportType: 'sick',
        academicYearLabel: year?.label,
        schoolLevel: filterLevel === 'ALL' ? null : filterLevel,
        gradeNumber: filterGrade === 'ALL' ? null : Number(filterGrade),
        classLabel: classLbl,
        language,
      });
      if (format === 'csv') {
        exportOfficialRosterCsv(rosters, fileName);
        toast.success(t('reports.exported'));
      } else if (format === 'xlsx') {
        exportOfficialRosterXlsx(rosters, fileName);
        toast.success(t('reports.exported'));
      } else if (format === 'drive') {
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

  const studentMap = useMemo(() => new Map(rows.map((row) => [row.student.id, row.student])), [rows]);

  const columns = useMemo<ColumnDef<EntityOf<'sickReports'>, unknown>[]>(
    () => [
      {
        id: 'student',
        header: t('sick.student'),
        accessorFn: (report) => studentMap.get(report.studentId)?.khmerName,
        cell: ({ row }) => (
          <div>
            <p className="font-semibold text-xs text-foreground">
              {studentMap.get(row.original.studentId)?.khmerName ?? '—'}
            </p>
            <p className="font-mono text-[11px] text-muted-foreground">
              {studentMap.get(row.original.studentId)?.studentCode}
            </p>
          </div>
        ),
      },
      {
        id: 'dates',
        header: t('common.dateRange'),
        accessorFn: (report) => report.startDate,
        cell: ({ row }) => (
          <div className="text-xs">
            <span className="font-medium text-foreground">
              {formatDate(row.original.startDate, language)} – {formatDate(row.original.endDate, language)}
            </span>
            <span className="block text-[11px] text-muted-foreground">
              {t('sick.schoolDays', {
                count: countSchoolDays(row.original.startDate, row.original.endDate, school, events, {
                  gradeNumber: rows.find((entry) => entry.student.id === row.original.studentId)?.enrollment?.gradeNumber,
                  classIds: rows.find((entry) => entry.student.id === row.original.studentId)?.schoolClass?.id
                    ? [rows.find((entry) => entry.student.id === row.original.studentId)!.schoolClass!.id]
                    : [],
                }),
              })}
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'reason',
        header: t('sick.reason'),
        cell: ({ row }) => <span className="line-clamp-2 max-w-[220px] text-xs">{row.original.reason}</span>,
      },
      {
        id: 'notified',
        header: t('sick.guardianNotified'),
        accessorFn: (report) => report.guardianNotified,
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Checkbox
              checked={row.original.guardianNotified}
              disabled
              aria-label={t('sick.guardianNotified')}
            />
            <span className="text-xs font-medium text-muted-foreground">
              {row.original.guardianNotified ? 'Yes' : 'No'}
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'approvalStatus',
        header: t('sick.status'),
        cell: ({ row }) => <StatusBadge status={row.original.approvalStatus} />,
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            {can('SICK_REPORT_APPROVE') && row.original.approvalStatus === 'PENDING' ? (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setApproving(row.original)}
                aria-label={t('sick.approve')}
              >
                <Check className="size-4 text-success" />
              </Button>
            ) : null}
            {can('SICK_REPORT_UPDATE') ? (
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
    [t, language, studentMap, school, events, rows, can],
  );

  async function decide(approve: boolean) {
    if (!approving) return;
    setBusy(true);
    try {
      const db = getDb();
      const updated = await db.repos.sickReports.update(approving.id, {
        approvalStatus: approve ? 'APPROVED' : 'REJECTED',
        approvedBy: db.actor?.id ?? null,
        approvedAt: new Date().toISOString(),
        approvalNote,
      });
      if (approve) {
        const result = await applySickReportAttendance(db, updated);
        toast.success(
          `${t('sick.approve')} · ${t('attendance.saved')} (${result.written})`,
        );
      } else {
        toast.success(t('common.savedLocally'));
      }
      setApproving(null);
      setApprovalNote('');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('sick.title')}
        subtitle={t('sick.subtitle')}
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
                <DropdownMenuItem onClick={() => void handleExport('xlsx')}>
                  <FileSpreadsheet className="size-4" />
                  {t('reports.exportOfficialSickXlsx', 'បញ្ជីសិស្សឈឺផ្លូវការ (.xlsx)')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleExport('csv')}>
                  <FileDown className="size-4" />
                  {t('reports.exportOfficialSickCsv', 'បញ្ជីសិស្សឈឺផ្លូវការ (.csv)')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleExport('drive')}>
                  <UploadCloud className="size-4" />
                  {t('sync.saveToDrive', 'រក្សាទុកក្នុង Google Drive')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {can('SICK_REPORT_CREATE') ? (
              <Button
                onClick={() => {
                  setEditing(null);
                  setOpen(true);
                }}
              >
                <Plus className="size-4" />
                {t('sick.add')}
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={filterLevel}
          onValueChange={(val) => {
            setFilterLevel(val as SchoolLevel | 'ALL');
            setFilterGrade('ALL');
            setFilterClassId('ALL');
          }}
        >
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t('schoolLevels.ALL', 'កម្រិតទាំងអស់')}</SelectItem>
            {SCHOOL_LEVELS.map((level) => (
              <SelectItem key={level} value={level}>
                {t(schoolLevelLabelKey(level))}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={filterGrade}
          onValueChange={(val) => {
            setFilterGrade(val);
            setFilterClassId('ALL');
          }}
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t('grades.allGrades', 'ថ្នាក់ទាំងអស់')}</SelectItem>
            {availableGrades.map((num) => (
              <SelectItem key={num} value={String(num)}>
                {gradeLabel(num)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={filterClassId} onValueChange={setFilterClassId}>
          <SelectTrigger className="w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{t('common.allClasses', 'បន្ទប់ទាំងអស់')}</SelectItem>
            {availableClasses.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {classLabel(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <DataTable
        data={filteredReports}
        columns={columns}
        getRowId={(report) => report.id}
        searchPlaceholder={t('common.searchPlaceholder')}
        emptyTitle={t('sick.noReports')}
      />
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Stethoscope className="size-3.5" />
        {t('sick.restrictedHint')}
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          <SickForm
            report={editing}
            onClose={() => {
              setOpen(false);
              setEditing(null);
            }}
          />
        ) : null}
      </Dialog>

      <Dialog open={Boolean(approving)} onOpenChange={(value) => !value && setApproving(null)}>
        {approving ? (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('sick.approval')}</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              {formatDate(approving.startDate, language)} – {formatDate(approving.endDate, language)}
            </p>
            <p className="mt-1 text-sm">{approving.reason}</p>
            <Field label={t('common.notes')} className="mt-3">
              <Textarea
                value={approvalNote}
                onChange={(event) => setApprovalNote(event.target.value)}
                rows={2}
              />
            </Field>
            <p className="mt-2 text-[11px] text-muted-foreground">{t('sick.restrictedHint')}</p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setApproving(null)} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="outline"
                className="text-destructive"
                onClick={() => void decide(false)}
                disabled={busy}
              >
                <X className="size-4" />
                {t('sick.reject')}
              </Button>
              <Button onClick={() => void decide(true)} loading={busy}>
                <Check className="size-4" />
                {t('sick.approve')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function SickForm({
  report,
  onClose,
}: {
  report: EntityOf<'sickReports'> | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith('km') ? 'km' : 'en';
  const year = useSelectedAcademicYear();
  const classes = useClassesForYear(year?.id);
  const rows = useStudentRows(year?.id);
  const guardians = useCollection('guardians');
  const studentGuardians = useCollection('studentGuardians');

  // Filter state for finding students easily
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [filterClassId, setFilterClassId] = useState<string>('ALL');

  const [studentId, setStudentId] = useState(report?.studentId ?? '');
  const [startDate, setStartDate] = useState(report?.startDate ?? new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(report?.endDate ?? new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState(report?.reason ?? '');
  const [restrictedNotes, setRestrictedNotes] = useState(report?.restrictedNotes ?? '');
  const [guardianNotified, setGuardianNotified] = useState(report?.guardianNotified ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If editing, find and set initial filters
  const selectedStudentRow = useMemo(
    () => rows.find((row) => row.student.id === studentId),
    [rows, studentId],
  );

  // Filter classes by grade
  const availableClasses = useMemo(() => {
    if (filterGrade === 'ALL') return classes;
    const g = Number(filterGrade);
    return classes.filter((c) => c.gradeNumber === g);
  }, [classes, filterGrade]);

  // Filter students by Grade and Class
  const filteredStudentRows = useMemo(() => {
    return rows.filter((row) => {
      if (row.student.deleted) return false;
      if (filterGrade !== 'ALL') {
        const g = Number(filterGrade);
        if (row.enrollment?.gradeNumber !== g) return false;
      }
      if (filterClassId !== 'ALL') {
        if (row.schoolClass?.id !== filterClassId) return false;
      }
      return true;
    });
  }, [rows, filterGrade, filterClassId]);

  // Searchable student combobox options
  const studentOptions = useMemo(() => {
    return filteredStudentRows.map((row) => {
      const clsName = row.schoolClass ? classLabel(row.schoolClass) : gradeLabel(row.enrollment?.gradeNumber, language);
      return {
        value: row.student.id,
        label: `${row.student.khmerName} ${row.student.englishName ? `(${row.student.englishName})` : ''} · ${row.student.studentCode}`,
        hint: clsName,
      };
    });
  }, [filteredStudentRows, language]);

  // Guardians linked to the selected student
  const studentGuardianList = useMemo(() => {
    if (!studentId) return [];
    const links = studentGuardians
      .filter((l) => l.studentId === studentId && !l.deleted)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.priority - b.priority);

    return links
      .map((link) => {
        const guardian = guardians.find((g) => g.id === link.guardianId);
        return guardian ? { link, guardian } : null;
      })
      .filter((item): item is { link: EntityOf<'studentGuardians'>; guardian: EntityOf<'guardians'> } => Boolean(item));
  }, [studentId, studentGuardians, guardians]);

  const relationshipLabel = (rel: string) => {
    switch (rel) {
      case 'FATHER':
        return language === 'km' ? 'ឪពុក' : 'Father';
      case 'MOTHER':
        return language === 'km' ? 'ម្តាយ' : 'Mother';
      case 'GRANDPARENT':
        return language === 'km' ? 'ជីដូន/ជីតា' : 'Grandparent';
      case 'SIBLING':
        return language === 'km' ? 'បងប្អូន' : 'Sibling';
      case 'AUNT_UNCLE':
        return language === 'km' ? 'មីង/ពូ' : 'Aunt/Uncle';
      case 'LEGAL_GUARDIAN':
        return language === 'km' ? 'អាណាព្យាបាលច្បាប់' : 'Legal Guardian';
      default:
        return language === 'km' ? 'ផ្សេងៗ' : 'Other';
    }
  };

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      const payload = {
        studentId,
        startDate,
        endDate,
        reason,
        restrictedNotes,
        guardianNotified,
        guardianNotifiedAt: guardianNotified ? new Date().toISOString() : null,
        approvalStatus: report?.approvalStatus ?? ('PENDING' as const),
        approvedBy: report?.approvedBy ?? null,
        approvedAt: report?.approvedAt ?? null,
        approvalNote: report?.approvalNote ?? '',
        attachmentFileIds: report?.attachmentFileIds ?? [],
        linkedAttendanceIds: report?.linkedAttendanceIds ?? [],
      };
      if (report) {
        const updated = await db.repos.sickReports.update(report.id, payload);
        if (updated.approvalStatus === 'APPROVED') {
          await applySickReportAttendance(db, updated);
        }
      } else {
        await db.repos.sickReports.create(payload);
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
    <DialogContent className="max-w-xl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Stethoscope className="size-5 text-primary" />
          <span>{report ? t('sick.edit') : t('sick.add')}</span>
        </DialogTitle>
      </DialogHeader>

      <div className="space-y-4">
        {/* Student Filtering Controls */}
        <div className="rounded-xl border bg-muted/30 p-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Users className="size-3.5 text-primary" />
              <span>{t('sick.student')}</span>
            </span>
            <span className="text-[11px] text-muted-foreground">
              {filteredStudentRows.length} {t('students.title')}
            </span>
          </div>

          {/* Grade & Class Quick Filters */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-muted-foreground mb-1 block">
                {t('students.filterGrade')}
              </label>
              <Select
                value={filterGrade}
                onValueChange={(val) => {
                  setFilterGrade(val);
                  setFilterClassId('ALL');
                }}
              >
                <SelectTrigger className="h-8 text-xs bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t('schedule.allLevels')}</SelectItem>
                  <SelectItem value="0">{gradeLabel(0, language)}</SelectItem>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((g) => (
                    <SelectItem key={g} value={String(g)}>
                      {gradeLabel(g, language)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-muted-foreground mb-1 block">
                {t('students.filterClass')}
              </label>
              <Select value={filterClassId} onValueChange={setFilterClassId}>
                <SelectTrigger className="h-8 text-xs bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t('schedule.allClasses')}</SelectItem>
                  {availableClasses.map((cls) => (
                    <SelectItem key={cls.id} value={cls.id}>
                      {classLabel(cls)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Searchable Student Selector */}
          <div>
            <label className="text-xs font-semibold text-foreground mb-1 block">
              {t('sick.student')} <span className="text-destructive">*</span>
            </label>
            <Combobox
              options={studentOptions}
              value={studentId}
              onChange={setStudentId}
              placeholder={language === 'km' ? 'ស្វែងរកសិស្សតាមឈ្មោះ ឬ អត្តលេខ…' : 'Search student by name or ID…'}
              searchPlaceholder={t('common.searchPlaceholder')}
            />
          </div>
        </div>

        {/* Selected Student & Parent/Guardian Details Card */}
        {selectedStudentRow ? (
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between border-b border-primary/10 pb-2">
              <div className="flex items-center gap-2">
                <div className="flex size-7 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary">
                  {(selectedStudentRow.student.khmerName || '?')[0]}
                </div>
                <div>
                  <p className="font-bold text-xs text-foreground">
                    {selectedStudentRow.student.khmerName}{' '}
                    {selectedStudentRow.student.englishName ? `(${selectedStudentRow.student.englishName})` : ''}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {selectedStudentRow.student.studentCode} ·{' '}
                    {selectedStudentRow.schoolClass
                      ? classLabel(selectedStudentRow.schoolClass)
                      : gradeLabel(selectedStudentRow.enrollment?.gradeNumber, language)}
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-[10px]">
                {selectedStudentRow.student.gender === 'FEMALE' ? (language === 'km' ? 'ស្រី' : 'Female') : (language === 'km' ? 'ប្រុស' : 'Male')}
              </Badge>
            </div>

            {/* Parent & Guardian Contacts */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Users className="size-3 text-primary" />
                <span>{t('students.guardians')}</span>
              </p>

              {studentGuardianList.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {studentGuardianList.map(({ link, guardian }) => (
                    <div
                      key={guardian.id}
                      className="rounded-lg border bg-card p-2 text-xs space-y-1 shadow-2xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground">
                          {guardian.khmerName} {guardian.englishName ? `(${guardian.englishName})` : ''}
                        </span>
                        <Badge variant={link.isPrimary ? 'default' : 'secondary'} className="text-[9px] px-1.5 py-0">
                          {relationshipLabel(link.relationship)}
                        </Badge>
                      </div>

                      {guardian.phone ? (
                        <div className="flex items-center gap-1.5 text-primary font-medium">
                          <Phone className="size-3 shrink-0" />
                          <a
                            href={`tel:${guardian.phone}`}
                            className="hover:underline tracking-wide"
                            title="Call phone"
                          >
                            {guardian.phone}
                          </a>
                          {link.isEmergency ? (
                            <Badge variant="destructive" className="ml-auto text-[8px] px-1 py-0">
                              Emergency
                            </Badge>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground italic">No phone number</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 p-2 text-xs text-warning-foreground dark:text-warning">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span>{t('students.noGuardians')}</span>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* Date Pickers */}
        <FormGrid>
          <Field label={t('sick.startDate')} required>
            <DatePicker value={startDate} onChange={setStartDate} required />
          </Field>
          <Field label={t('sick.endDate')} required>
            <DatePicker value={endDate} onChange={setEndDate} min={startDate} required />
          </Field>
          <div className="flex items-center sm:col-span-2 pt-1">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <Checkbox
                checked={guardianNotified}
                onCheckedChange={(checked) => setGuardianNotified(checked === true)}
              />
              <span>{t('sick.guardianNotified')}</span>
            </label>
          </div>
        </FormGrid>

        {/* Reason */}
        <Field label={t('sick.reason')} required>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            placeholder={t('sick.reasonPlaceholder')}
          />
        </Field>

        {/* Restricted Notes */}
        <Field label={t('sick.restricted')} hint={t('sick.restrictedHint')}>
          <Textarea
            value={restrictedNotes}
            onChange={(event) => setRestrictedNotes(event.target.value)}
            rows={2}
          />
        </Field>

        {/* Supporting Documents */}
        {report ? (
          <div>
            <Label>{t('sick.supportingDocument')}</Label>
            <FileUpload ownerType="sickReports" ownerId={report.id} restricted />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t('common.attachments')}: {t('common.savedLocalHint')}
          </p>
        )}

        {error ? (
          <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>

      <DialogFooter className="mt-4">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button
          onClick={submit}
          loading={busy}
          disabled={!studentId || !reason.trim() || endDate < startDate}
        >
          {t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
