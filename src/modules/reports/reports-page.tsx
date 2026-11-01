import { gradeLabel, classLabel } from '@/lib/school-labels';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileDown, FileSpreadsheet, Printer, ShieldAlert, UploadCloud } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Field, FormGrid } from '@/components/forms/field';
import {
  Badge,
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
  useSchool,
  useSelectedAcademicYear,
  useStudentRows,
  useTeacherScope,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import { buildReport, REPORT_IDS, type ReportId } from '@/services/reports/report-builder';
import {
  exportCsv,
  exportXlsx,
  printReport,
  exportFullSchool,
  saveExportToDrive,
  prepareOfficialSickRosters,
  prepareOfficialStudentRosters,
  exportOfficialRosterXlsx,
  exportOfficialRosterCsv,
  buildExportFileName,
} from '@/services/exports/export';
import {
  GRADES,
  SCHOOL_LEVELS,
  SCHOOL_LEVEL_GRADES,
  schoolLevelLabelKey,
  type SchoolLevel,
} from '@/lib/constants';
import { errorMessage } from '@/lib/utils';

export function ReportsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const selectedYear = useSelectedAcademicYear();
  const school = useSchool();
  const { can, role } = usePermissions();
  const [reportId, setReportId] = useState<ReportId>('studentRoster');
  const [schoolLevel, setSchoolLevel] = useState<SchoolLevel | 'ALL'>('ALL');
  const [grade, setGrade] = useState<string>('all');
  const [classId, setClassId] = useState<string>('all');
  const [date, setDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [studentId, setStudentId] = useState('all');
  const [result, setResult] = useState<ReturnType<typeof buildReport> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allClasses = useClassesForYear(selectedYear?.id);
  const { assignedClassIds } = useTeacherScope();
  const classes = allClasses.filter((item) => !assignedClassIds || assignedClassIds.has(item.id));
  const students = useStudentRows(selectedYear?.id);

  const needsDate = reportId === 'attendanceByDate';
  const needsRange = reportId === 'attendanceByStudent' || reportId === 'monthlyAttendance';
  const needsClass =
    role !== 'ADMIN' ||
    ['studentsByClass', 'attendanceByDate', 'classTimetable'].includes(reportId);
  const needsGrade = [
    'studentsByGrade',
    'studentsByClass',
    'studentRoster',
    'teacherAssignments',
    'sickSummary',
  ].includes(reportId);
  const needsStudent = reportId === 'attendanceByStudent';

  const availableGrades = useMemo(() => {
    if (schoolLevel === 'ALL') return GRADES;
    return SCHOOL_LEVEL_GRADES[schoolLevel];
  }, [schoolLevel]);

  const filteredClasses = useMemo(
    () =>
      classes.filter((item) => {
        if (schoolLevel !== 'ALL' && !SCHOOL_LEVEL_GRADES[schoolLevel].includes(item.gradeNumber)) {
          return false;
        }
        if (grade !== 'all' && item.gradeNumber !== Number(grade)) {
          return false;
        }
        return true;
      }),
    [classes, schoolLevel, grade],
  );

  const canRun =
    Boolean(selectedYear) && can('REPORT_VIEW') && (role === 'ADMIN' || classId !== 'all');

  function generate() {
    setError(null);
    try {
      const db = getDb();
      const built = buildReport(db, {
        reportId,
        language,
        t,
        filters: {
          academicYearId: selectedYear?.id ?? '',
          schoolLevel: schoolLevel === 'ALL' ? null : schoolLevel,
          gradeNumber: grade === 'all' ? null : Number(grade),
          classId: classId === 'all' ? null : classId,
          date: date || undefined,
          startDate: startDate || selectedYear?.startDate,
          endDate: endDate || selectedYear?.endDate,
          studentId: studentId === 'all' ? null : studentId,
        },
      });
      setResult(built);
    } catch (cause) {
      setError(errorMessage(cause));
      setResult(null);
    }
  }

  function download(kind: 'xlsx' | 'csv') {
    if (!result) return;
    try {
      const selectedClassObj = classId !== 'all' ? classes.find((c) => c.id === classId) : null;
      const classLbl = selectedClassObj ? classLabel(selectedClassObj, language) : null;
      const activeGradeNum = grade === 'all' ? null : Number(grade);

      const fileName = buildExportFileName({
        reportType:
          result.id === 'sickSummary'
            ? 'sick'
            : result.id === 'studentRoster' || result.id === 'studentsByClass'
              ? 'roster'
              : 'report',
        academicYearLabel: selectedYear?.label,
        schoolLevel: schoolLevel === 'ALL' ? null : schoolLevel,
        gradeNumber: activeGradeNum,
        classLabel: classLbl,
        language,
      });

      if (result.id === 'sickSummary') {
        const db = getDb();
        const rosters = prepareOfficialSickRosters(db, {
          academicYearId: selectedYear?.id,
          schoolLevel: schoolLevel === 'ALL' ? null : schoolLevel,
          gradeNumber: grade === 'all' ? null : Number(grade),
          classId: classId === 'all' ? null : classId,
          startDate: startDate || selectedYear?.startDate,
          endDate: endDate || selectedYear?.endDate,
          language,
        });
        if (kind === 'csv') exportOfficialRosterCsv(rosters, fileName);
        else exportOfficialRosterXlsx(rosters, fileName);
        toast.success(t('reports.exported'));
        return;
      }

      if (result.id === 'studentRoster' || result.id === 'studentsByClass') {
        const db = getDb();
        const rosters = prepareOfficialStudentRosters(db, {
          academicYearId: selectedYear?.id,
          schoolLevel: schoolLevel === 'ALL' ? null : schoolLevel,
          gradeNumber: grade === 'all' ? null : Number(grade),
          classId: classId === 'all' ? null : classId,
          language,
        });
        if (kind === 'csv') exportOfficialRosterCsv(rosters, fileName);
        else exportOfficialRosterXlsx(rosters, fileName);
        toast.success(t('reports.exported'));
        return;
      }

      if (kind === 'csv') exportCsv(result.columns, result.rows, fileName);
      else
        exportXlsx(
          [
            {
              name: t(`reports.${result.id}`).slice(0, 30),
              columns: result.columns,
              rows: result.rows,
            },
          ],
          fileName,
        );
      toast.success(t('reports.exported'));
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  function print() {
    if (!result) return;
    try {
      printReport({
        title: t(`reports.${result.id}`),
        subtitle: result.subtitle,
        schoolName: school?.nameKm ?? 'Don Bosco School Teuk Thla',
        columns: result.columns,
        rows: result.rows,
        direction: language,
      });
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  function downloadFullSchool() {
    try {
      const db = getDb();
      exportFullSchool(db);
      toast.success(t('reports.exported'));
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  async function saveFullSchoolToDrive() {
    try {
      const db = getDb();
      const res = exportFullSchool(db, { autoDownload: false });
      await saveExportToDrive(
        'attachments',
        res.fileName,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        res.uint8Array,
      );
      toast.success(t('reports.exported') + ' (Google Drive / attachments)');
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  return (
    <div>
      <PageHeader title={t('reports.title')} subtitle={t('reports.subtitle')} />

      <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-sm">{t('reports.filters')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field label={t('reports.reportType')} required>
              <Select
                value={reportId}
                onValueChange={(value) => {
                  setReportId(value as ReportId);
                  setResult(null);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_IDS.map((id) => (
                    <SelectItem key={id} value={id}>
                      {t(`reports.${id}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <FormGrid columns={1} className="gap-3">
              {needsGrade ? (
                <Field label={t('schoolLevels.filterLevel', 'កម្រិតសិក្សា / School Level')}>
                  <Select
                    value={schoolLevel}
                    onValueChange={(value) => {
                      setSchoolLevel(value as SchoolLevel | 'ALL');
                      setGrade('all');
                      setClassId('all');
                    }}
                  >
                    <SelectTrigger>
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
                </Field>
              ) : null}

              {needsGrade ? (
                <Field label={t('dashboard.filterGrade')}>
                  <Select
                    value={grade}
                    onValueChange={(value) => {
                      setGrade(value);
                      setClassId('all');
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t('grades.allGrades')}</SelectItem>
                      {availableGrades.map((number) => (
                        <SelectItem key={number} value={String(number)}>
                          {gradeLabel(number)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ) : null}

              {needsClass ? (
                <Field label={t('dashboard.filterClass')}>
                  <Select value={classId} onValueChange={setClassId}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {role === 'ADMIN' ? (
                        <SelectItem value="all">{t('common.all')}</SelectItem>
                      ) : null}
                      {filteredClasses.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {classLabel(item)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ) : null}

              {needsStudent ? (
                <Field label={t('students.title')}>
                  <Select value={studentId} onValueChange={setStudentId}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {role === 'ADMIN' ? (
                        <SelectItem value="all">{t('common.all')}</SelectItem>
                      ) : null}
                      {students.map((row) => (
                        <SelectItem key={row.student.id} value={row.student.id}>
                          {row.student.khmerName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ) : null}

              {needsDate ? (
                <Field label={t('common.date')}>
                  <Input
                    type="date"
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                  />
                </Field>
              ) : null}

              {needsRange ? (
                <>
                  <Field label={t('common.from')}>
                    <Input
                      type="date"
                      value={startDate}
                      onChange={(event) => setStartDate(event.target.value)}
                    />
                  </Field>
                  <Field label={t('common.to')}>
                    <Input
                      type="date"
                      value={endDate}
                      onChange={(event) => setEndDate(event.target.value)}
                    />
                  </Field>
                </>
              ) : null}
            </FormGrid>

            <Button className="w-full" onClick={generate} disabled={!canRun}>
              <FileDown className="size-4" />
              {t('reports.generate')}
            </Button>
            {!selectedYear ? (
              <p className="text-[11px] text-destructive">{t('years.noYears')}</p>
            ) : null}
            <p className="text-[11px] text-muted-foreground">{t('reports.khmersSupport')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <div className="flex items-center gap-2">
              <CardTitle className="text-sm">
                {result ? t(`reports.${result.id}`) : t('common.preview')}
              </CardTitle>
              {result ? (
                <Badge variant="muted">{t('reports.rows', { count: result.rows.length })}</Badge>
              ) : null}
              {result?.restricted ? (
                <Badge variant="destructive">
                  <ShieldAlert className="size-3" />
                  {t('files.restricted')}
                </Badge>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => download('xlsx')}
                disabled={!result || !can('REPORT_EXPORT')}
              >
                <FileSpreadsheet className="size-4" />
                {t('reports.exportXlsx')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => download('csv')}
                disabled={!result || !can('REPORT_EXPORT')}
              >
                {t('reports.exportCsv')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={print}
                disabled={!result || !can('REPORT_EXPORT')}
              >
                <Printer className="size-4" />
                {t('reports.exportPdf')}
              </Button>
              {role === 'ADMIN' ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={downloadFullSchool}
                    disabled={!can('REPORT_EXPORT')}
                  >
                    <FileSpreadsheet className="size-4" />
                    {t('reports.exportFullSchool')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void saveFullSchoolToDrive()}
                    disabled={!can('REPORT_EXPORT')}
                  >
                    <UploadCloud className="size-4" />
                    {t('reports.saveSchoolDrive')}
                  </Button>
                </>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            {error ? (
              <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            ) : !result ? (
              <EmptyState title={t('reports.selectReport')} description={t('reports.printHint')} />
            ) : result.rows.length === 0 ? (
              <EmptyState title={t('reports.empty')} description={t('common.noResultsHint')} />
            ) : (
              <div className="max-h-[620px] overflow-auto rounded-md border">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-muted/80 backdrop-blur">
                    <TableRow className="hover:bg-transparent">
                      {result.columns.map((column) => (
                        <TableHead key={column.key}>{column.label}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.rows.slice(0, 200).map((row, index) => (
                      <TableRow key={index}>
                        {result.columns.map((column) => (
                          <TableCell key={column.key} className="whitespace-nowrap text-xs">
                            {String(row[column.key] ?? '—')}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {result.rows.length > 200 ? (
                  <p className="p-2 text-center text-[11px] text-muted-foreground">
                    {t('reports.rows', { count: result.rows.length })} · 200
                  </p>
                ) : null}
              </div>
            )}
            {result ? (
              <p className="mt-2 text-[11px] text-muted-foreground">{t('reports.printHint')}</p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
