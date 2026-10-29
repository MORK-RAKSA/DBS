import { gradeLabel } from '@/lib/school-labels';
import { rankScores, rankLabel } from '@/services/student-ranking';
import { ClassAcademicConfig } from '@/components/forms/class-academic-config';
import { Dialog } from '@/components/ui/dialog';
import { classLabel } from '@/lib/school-labels';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Award, BookOpen, DoorOpen, Plus, Save, Search, Users } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EmptyState } from '@/components/feedback/empty-state';
import {
  useClassesForYear,
  useCollection,
  useSelectedAcademicYear,
  useStudentRows,
  useTeacherScope,
} from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { GRADES } from '@/lib/constants';
import { getDb } from '@/services/runtime';
import { errorMessage } from '@/lib/utils';
import type { ExaminationType } from '@/types/domain';

function scoreToGrade(score: number): string {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  if (score >= 50) return 'E';
  return 'F';
}

function gradeColor(grade: string): string {
  switch (grade) {
    case 'A':
      return 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30';
    case 'B':
      return 'bg-blue-500/15 text-blue-600 border-blue-500/30';
    case 'C':
      return 'bg-cyan-500/15 text-cyan-600 border-cyan-500/30';
    case 'D':
      return 'bg-amber-500/15 text-amber-600 border-amber-500/30';
    case 'E':
      return 'bg-orange-500/15 text-orange-600 border-orange-500/30';
    default:
      return 'bg-destructive/15 text-destructive border-destructive/30';
  }
}

export function GradesPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const year = useSelectedAcademicYear();
  const classes = useClassesForYear(year?.id);
  const subjects = useCollection('subjects');
  const rows = useStudentRows(year?.id);
  const examScores = useCollection('examinationScores');
  const { can, role } = usePermissions();
  const { teacher, assignedClassIds, assignedSubjectIds } = useTeacherScope();

  const [activeTab, setActiveTab] = useState<'overview' | 'manage_scores' | 'school_wide'>(
    role === 'ADMIN' ? 'overview' : 'manage_scores',
  );

  // Available classes: teachers only see assigned classes; admins/staff see all
  const availableClasses = useMemo(() => {
    if (!assignedClassIds) return classes;
    return classes.filter((c) => assignedClassIds.has(c.id));
  }, [classes, assignedClassIds]);

  // Available subjects: teachers only see assigned subjects; admins/staff see all
  const availableSubjects = useMemo(() => {
    if (!assignedSubjectIds) return subjects;
    return subjects.filter((s) => assignedSubjectIds.has(s.id));
  }, [subjects, assignedSubjectIds]);

  // State for score management
  const [selectedClassId, setSelectedClassId] = useState('');
  const [academicOpen, setAcademicOpen] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [examType, setExamType] = useState<ExaminationType>('MONTHLY');
  const [termOrMonth, setTermOrMonth] = useState('October');
  const [scores, setScores] = useState<Record<string, { score: string; comments: string }>>({});
  const [saving, setSaving] = useState(false);

  const activeClassId = selectedClassId || availableClasses[0]?.id || '';
  const activeClass = availableClasses.find((c) => c.id === activeClassId);

  // Filter subjects applicable to active class grade
  const classSubjects = useMemo(() => {
    if (!activeClass) return availableSubjects;
    return availableSubjects.filter((s) => s.gradeNumbers.includes(activeClass.gradeNumber));
  }, [activeClass, availableSubjects]);

  const activeSubjectId = classSubjects.some((item) => item.id === selectedSubjectId)
    ? selectedSubjectId
    : classSubjects[0]?.id || '';
  const configuredPeriods = activeClass?.assessmentPeriods ?? [];
  const selectablePeriods = configuredPeriods.filter((item) =>
    examType === 'MIDTERM' ? item.kind === 'TERM' : item.kind === 'SEMESTER',
  );
  const needsConfiguredPeriod = examType !== 'MONTHLY';
  const assessmentPeriod = configuredPeriods.find((item) => item.id === termOrMonth);
  const periodKey = assessmentPeriod?.id ?? termOrMonth;

  // Students in active class
  const classStudents = useMemo(() => {
    return rows.filter((r) => r.enrollment?.classId === activeClassId);
  }, [rows, activeClassId]);

  const rankings = useMemo(
    () =>
      rankScores(
        classStudents.map(({ student }) => {
          const saved = examScores
            .filter(
              (record) =>
                record.studentId === student.id &&
                record.classId === activeClassId &&
                record.academicYearId === year?.id &&
                record.subjectId === activeSubjectId &&
                record.examType === examType &&
                record.termOrMonth === periodKey,
            )
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
          return { studentId: student.id, score: saved?.score ?? null };
        }),
      ),
    [classStudents, examScores, activeClassId, year?.id, activeSubjectId, examType, periodKey],
  );
  const rankMap = new Map(rankings.map((item) => [item.studentId, item.rank]));
  const rankedStudents = rankings
    .map((item) => classStudents.find((row) => row.student.id === item.studentId)!)
    .filter(Boolean);
  // Load existing examination scores into edit state when class/subject/examType changes
  useEffect(() => {
    if (!year || !activeClassId || !activeSubjectId) return;
    const initial: Record<string, { score: string; comments: string }> = {};
    for (const row of classStudents) {
      const existing = examScores.find(
        (es) =>
          es.studentId === row.student.id &&
          es.academicYearId === year.id &&
          es.classId === activeClassId &&
          es.subjectId === activeSubjectId &&
          es.examType === examType &&
          es.termOrMonth === termOrMonth &&
          !es.deleted,
      );
      if (existing) {
        initial[row.student.id] = {
          score: String(existing.score),
          comments: existing.comments,
        };
      } else {
        initial[row.student.id] = { score: '', comments: '' };
      }
    }
    setScores(initial);
  }, [year, activeClassId, activeSubjectId, examType, termOrMonth, classStudents, examScores]);

  // Calculate statistics
  const scoreStats = useMemo(() => {
    const validScores = Object.values(scores)
      .filter((s) => s.score.trim() !== '')
      .map((s) => Number(s.score))
      .filter((n) => !isNaN(n) && n >= 0 && n <= 100);

    if (validScores.length === 0) {
      return { average: 0, passCount: 0, failCount: 0, passRate: 0, highest: 0, lowest: 0 };
    }
    const sum = validScores.reduce((a, b) => a + b, 0);
    const average = Number((sum / validScores.length).toFixed(1));
    const passCount = validScores.filter((n) => n >= 50).length;
    const failCount = validScores.length - passCount;
    const passRate = Number(((passCount / validScores.length) * 100).toFixed(1));
    const highest = Math.max(...validScores);
    const lowest = Math.min(...validScores);
    return { average, passCount, failCount, passRate, highest, lowest };
  }, [scores]);

  async function handleSaveScores() {
    if (!year || !activeClassId || !activeSubjectId) return;
    if (!termOrMonth.trim()) {
      toast.error(t('academics.select'));
      return;
    }
    if (
      needsConfiguredPeriod &&
      (!assessmentPeriod || !selectablePeriods.some((item) => item.id === assessmentPeriod.id))
    ) {
      toast.error(t('academics.select'));
      return;
    }
    if (
      Object.values(scores).some(
        (item) =>
          item.score.trim() !== '' &&
          (!Number.isFinite(Number(item.score)) ||
            Number(item.score) < 0 ||
            Number(item.score) > 100),
      )
    ) {
      toast.error(t('grades.invalidScore'));
      return;
    }
    setSaving(true);
    try {
      const db = getDb();
      for (const row of classStudents) {
        const item = scores[row.student.id];
        if (!item || item.score.trim() === '') continue;

        const numScore = Number(item.score);
        if (isNaN(numScore) || numScore < 0 || numScore > 100) continue;

        const letter = scoreToGrade(numScore);

        const existing = examScores.find(
          (es) =>
            es.studentId === row.student.id &&
            es.academicYearId === year.id &&
            es.classId === activeClassId &&
            es.subjectId === activeSubjectId &&
            es.examType === examType &&
            es.termOrMonth === termOrMonth &&
            !es.deleted,
        );

        if (existing) {
          await db.repos.examinationScores.update(existing.id, {
            score: numScore,
            grade: letter,
            comments: item.comments,
            recordedByTeacherId: teacher?.id ?? null,
          });
        } else {
          await db.repos.examinationScores.create({
            studentId: row.student.id,
            academicYearId: year.id,
            classId: activeClassId,
            subjectId: activeSubjectId,
            examType,
            termOrMonth,
            score: numScore,
            maxScore: 100,
            grade: letter,
            comments: item.comments,
            recordedByTeacherId: teacher?.id ?? null,
          });
        }
      }
      toast.success(t('common.savedLocally') || 'Scores saved successfully');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // School-wide scores table filtering
  const [filterGrade, setFilterGrade] = useState('ALL');
  const [filterClass, setFilterClass] = useState('ALL');
  const [filterSubject, setFilterSubject] = useState('ALL');
  const [schoolSearch, setSchoolSearch] = useState('');

  const schoolWideScores = useMemo(() => {
    if (role !== 'ADMIN') return [];
    return examScores
      .filter((es) => es.academicYearId === year?.id && !es.deleted)
      .map((es) => {
        const student = rows.find((r) => r.student.id === es.studentId);
        const cls = classes.find((c) => c.id === es.classId);
        const sub = subjects.find((s) => s.id === es.subjectId);
        return { es, student, cls, sub };
      })
      .filter(({ es, student, cls }) => {
        if (filterGrade !== 'ALL' && cls?.gradeNumber !== Number(filterGrade)) return false;
        if (filterClass !== 'ALL' && es.classId !== filterClass) return false;
        if (filterSubject !== 'ALL' && es.subjectId !== filterSubject) return false;
        if (schoolSearch.trim()) {
          const q = schoolSearch.toLowerCase();
          const name = student?.student.khmerName?.toLowerCase() ?? '';
          const code = student?.student.studentCode?.toLowerCase() ?? '';
          return name.includes(q) || code.includes(q);
        }
        return true;
      });
  }, [
    examScores,
    year?.id,
    rows,
    classes,
    subjects,
    filterGrade,
    filterClass,
    filterSubject,
    schoolSearch,
    role,
  ]);

  if (!year) {
    return <EmptyState title={t('years.noYears')} />;
  }

  return (
    <div className="space-y-4">
      <Dialog open={academicOpen} onOpenChange={setAcademicOpen}>
        {academicOpen && activeClass ? (
          <ClassAcademicConfig classId={activeClass.id} onClose={() => setAcademicOpen(false)} />
        ) : null}
      </Dialog>
      <PageHeader
        title={t('grades.title')}
        subtitle={`${t('grades.subtitle')} · ${year.label}`}
        actions={
          can('CLASS_CREATE') ? (
            <Button asChild>
              <Link to="/classes">
                <Plus className="size-4" />
                {t('classes.add')}
              </Link>
            </Button>
          ) : null
        }
      />

      <Tabs
        value={activeTab !== 'manage_scores' && role !== 'ADMIN' ? 'manage_scores' : activeTab}
        onValueChange={(val) => setActiveTab(val as typeof activeTab)}
      >
        <TabsList>
          {role === 'ADMIN' ? (
            <TabsTrigger value="overview">
              {t('grades.overviewTab') || 'កម្រិតថ្នាក់ (Levels)'}
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="manage_scores">
            {t('grades.scoresTab') || 'បញ្ចូលពិន្ទុប្រឡង (Exam Scores)'}
          </TabsTrigger>
          {role === 'ADMIN' ? (
            <TabsTrigger value="school_wide">
              {t('grades.schoolWideTab') || 'លទ្ធផលទូទាំងសាលា (School-wide Results)'}
            </TabsTrigger>
          ) : null}
        </TabsList>

        {/* Tab 1: Grades Overview */}
        <TabsContent value="overview">
          <div className="space-y-6">
            {[
              { key: 'kindergarten', grades: GRADES.filter((grade) => grade === 0) },
              { key: 'primary', grades: GRADES.filter((grade) => grade >= 1 && grade <= 6) },
              { key: 'lowerSecondary', grades: GRADES.filter((grade) => grade >= 7 && grade <= 9) },
              { key: 'upperSecondary', grades: GRADES.filter((grade) => grade >= 10) },
            ].map((group) => (
              <section key={group.key}>
                <h2 className="mb-3 text-base font-semibold">{t(`grades.${group.key}`)}</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {group.grades.map((grade) => {
                    const gradeClasses = classes.filter((item) => item.gradeNumber === grade);
                    const enrolled = rows.filter(
                      (row) => row.enrollment?.gradeNumber === grade,
                    ).length;
                    const gradeSubjects = subjects.filter((subject) =>
                      subject.gradeNumbers.includes(grade),
                    );
                    return (
                      <Card key={grade} className="transition-colors hover:border-primary/40">
                        <CardHeader className="pb-2">
                          <CardTitle className="flex items-center justify-between">
                            <span>{gradeLabel(grade, language)}</span>
                            <Badge variant="secondary">
                              {gradeClasses.length} {t('grades.classes')}
                            </Badge>
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                          <p className="flex items-center gap-1.5 text-muted-foreground">
                            <Users className="size-3.5" />
                            {t('grades.enrolled')}:{' '}
                            <span className="font-medium text-foreground">{enrolled}</span>
                          </p>
                          <p className="flex items-center gap-1.5 text-muted-foreground">
                            <BookOpen className="size-3.5" />
                            {t('grades.subjects')}:{' '}
                            <span className="font-medium text-foreground">
                              {gradeSubjects.length}
                            </span>
                          </p>
                          <div className="flex flex-wrap gap-1 pt-1">
                            {gradeClasses.length === 0 ? (
                              <span className="text-xs text-muted-foreground">
                                {t('grades.noClasses')}
                              </span>
                            ) : (
                              gradeClasses.map((item) => (
                                <Badge key={item.id} variant="outline">
                                  {classLabel(item)}
                                </Badge>
                              ))
                            )}
                          </div>
                          <div className="flex gap-2 pt-2">
                            <Button asChild variant="outline" size="sm" className="flex-1">
                              <Link to={`/classes?grade=${grade}`}>
                                <DoorOpen className="size-3.5" />
                                {t('grades.classes')}
                              </Link>
                            </Button>
                            <Button asChild variant="ghost" size="sm" className="flex-1">
                              <Link to="/subjects">
                                <BookOpen className="size-3.5" />
                                {t('grades.subjects')}
                              </Link>
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </TabsContent>

        {/* Tab 2: Manage Examination Scores */}
        <TabsContent value="manage_scores" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center justify-between">
                <span>{t('grades.enterScores') || 'Enter & Manage Examination Scores'}</span>
                {teacher ? (
                  <span className="text-xs font-normal text-muted-foreground">
                    Teacher: {teacher.khmerName} ({teacher.teacherCode})
                  </span>
                ) : null}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {/* Class Select */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    {t('classes.title') || 'Class'}
                  </label>
                  <Select value={activeClassId} onValueChange={setSelectedClassId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select Class" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableClasses.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {classLabel(c)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Subject Select */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    {t('subjects.title') || 'Subject'}
                  </label>
                  <Select value={activeSubjectId} onValueChange={setSelectedSubjectId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select Subject" />
                    </SelectTrigger>
                    <SelectContent>
                      {classSubjects.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {language === 'km' ? s.nameKm : s.nameEn} ({s.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Exam Type Select */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    {t('grades.examType') || 'Examination Type'}
                  </label>
                  <Select
                    value={examType}
                    onValueChange={(val) => {
                      setExamType(val as ExaminationType);
                      setTermOrMonth(val === 'MONTHLY' ? 'October' : '');
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MONTHLY">{t('grades.examTypes.MONTHLY')}</SelectItem>
                      <SelectItem value="MIDTERM">{t('grades.examTypes.MIDTERM')}</SelectItem>
                      <SelectItem value="SEMESTER_1">{t('grades.examTypes.SEMESTER_1')}</SelectItem>
                      <SelectItem value="SEMESTER_2">{t('grades.examTypes.SEMESTER_2')}</SelectItem>
                      <SelectItem value="FINAL">{t('grades.examTypes.FINAL')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Term / Month Name */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    {t('grades.termOrMonth') || 'Month / Term Name'}
                  </label>
                  {needsConfiguredPeriod ? (
                    <Select
                      value={
                        selectablePeriods.some((item) => item.id === termOrMonth) ? termOrMonth : ''
                      }
                      onValueChange={setTermOrMonth}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t('academics.select')} />
                      </SelectTrigger>
                      <SelectContent>
                        {selectablePeriods.map((item) => (
                          <SelectItem key={item.id} value={item.id}>
                            {language === 'km' ? item.nameKm : item.nameEn}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      value={termOrMonth}
                      onChange={(event) => setTermOrMonth(event.target.value)}
                      placeholder={t('grades.termOrMonth')}
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3">
                <p className="text-xs text-muted-foreground">
                  {configuredPeriods.length ? t('academics.classConfigured') : t('academics.none')}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAcademicOpen(true)}
                  disabled={!activeClass}
                >
                  {t('academics.title')}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t('grades.rankingHint')}</p>
              {/* Stats Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t text-xs">
                <div className="rounded-lg bg-muted/30 p-2.5">
                  <span className="text-muted-foreground block">{t('grades.classAverage')}</span>
                  <span className="text-base font-bold text-foreground">
                    {scoreStats.average} / 100
                  </span>
                </div>
                <div className="rounded-lg bg-muted/30 p-2.5">
                  <span className="text-muted-foreground block">Pass Rate (≥50%)</span>
                  <span className="text-base font-bold text-emerald-600">
                    {scoreStats.passRate}%
                  </span>
                </div>
                <div className="rounded-lg bg-muted/30 p-2.5">
                  <span className="text-muted-foreground block">Passed / Failed</span>
                  <span className="text-base font-bold text-foreground">
                    {scoreStats.passCount} pass · {scoreStats.failCount} fail
                  </span>
                </div>
                <div className="rounded-lg bg-muted/30 p-2.5">
                  <span className="text-muted-foreground block">Score Range</span>
                  <span className="text-base font-bold text-foreground">
                    {scoreStats.lowest} – {scoreStats.highest}
                  </span>
                </div>
              </div>

              {/* Student Scores Table */}
              {classStudents.length === 0 ? (
                <EmptyState
                  icon={<Users className="size-6" />}
                  title={t('students.noStudents')}
                  description="No students found in this class."
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/40 border-b">
                        <th className="p-2.5 text-left w-20">{t('grades.rank')}</th>
                        <th className="p-2.5 text-left w-32">{t('students.code')}</th>
                        <th className="p-2.5 text-left">{t('common.name')}</th>
                        <th className="p-2.5 text-center w-28">
                          {t('grades.score') || 'Score (0–100)'}
                        </th>
                        <th className="p-2.5 text-center w-20">
                          {t('grades.letterGrade') || 'Grade'}
                        </th>
                        <th className="p-2.5 text-left w-64">{t('common.notes')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rankedStudents.map(({ student }) => {
                        const val = scores[student.id]?.score ?? '';
                        const comments = scores[student.id]?.comments ?? '';
                        const num = Number(val);
                        const letter = !isNaN(num) && val !== '' ? scoreToGrade(num) : '—';

                        return (
                          <tr
                            key={student.id}
                            className="border-b last:border-b-0 hover:bg-muted/15"
                          >
                            <td className="p-2.5">
                              <Badge
                                variant={(rankMap.get(student.id) ?? 99) <= 3 ? 'warning' : 'muted'}
                              >
                                {rankLabel(rankMap.get(student.id) ?? null, language)}
                              </Badge>
                            </td>
                            <td className="p-2.5 font-mono text-[11px]">{student.studentCode}</td>
                            <td className="p-2.5 font-medium">
                              {student.khmerName}
                              <span className="block text-[10px] text-muted-foreground font-normal">
                                {student.englishName}
                              </span>
                            </td>
                            <td className="p-2 text-center">
                              <Input
                                type="number"
                                disabled={!can('GRADE_MANAGE')}
                                min={0}
                                max={100}
                                value={val}
                                onChange={(e) =>
                                  setScores((prev) => ({
                                    ...prev,
                                    [student.id]: {
                                      score: e.target.value,
                                      comments: prev[student.id]?.comments ?? '',
                                    },
                                  }))
                                }
                                placeholder="0–100"
                                className="h-8 text-center text-xs font-semibold mx-auto w-20"
                              />
                            </td>
                            <td className="p-2.5 text-center">
                              {letter !== '—' ? (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold border ${gradeColor(letter)}`}
                                >
                                  {letter}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="p-2">
                              <Input
                                value={comments}
                                disabled={!can('GRADE_MANAGE')}
                                onChange={(e) =>
                                  setScores((prev) => ({
                                    ...prev,
                                    [student.id]: {
                                      score: prev[student.id]?.score ?? '',
                                      comments: e.target.value,
                                    },
                                  }))
                                }
                                placeholder={t('grades.commentPlaceholder') || 'Remarks / Feedback'}
                                className="h-8 text-xs"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  onClick={() => void handleSaveScores()}
                  loading={saving}
                  disabled={!can('GRADE_MANAGE')}
                  className="gap-1.5"
                >
                  <Save className="size-4" />
                  <span>{t('common.save') || 'Save Scores'}</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: School-Wide Examination Results */}
        {role === 'ADMIN' ? (
          <TabsContent value="school_wide" className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold flex items-center justify-between">
                  <span>{t('grades.schoolWideTitle') || 'School-Wide Examination Results'}</span>
                  <Badge variant="secondary">
                    {t('grades.recordsCount', { count: schoolWideScores.length })}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Filters */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                    <Input
                      value={schoolSearch}
                      onChange={(e) => setSchoolSearch(e.target.value)}
                      placeholder="Search student name or code…"
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <Select value={filterGrade} onValueChange={setFilterGrade}>
                    <SelectTrigger className="w-[120px] h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Grades</SelectItem>
                      {GRADES.map((g) => (
                        <SelectItem key={g} value={String(g)}>
                          {gradeLabel(g)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={filterClass} onValueChange={setFilterClass}>
                    <SelectTrigger className="w-[120px] h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Classes</SelectItem>
                      {classes.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {classLabel(c)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={filterSubject} onValueChange={setFilterSubject}>
                    <SelectTrigger className="w-[140px] h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Subjects</SelectItem>
                      {subjects.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {language === 'km' ? s.nameKm : s.nameEn}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Table */}
                {schoolWideScores.length === 0 ? (
                  <EmptyState
                    icon={<Award className="size-6" />}
                    title="No examination records"
                    description="No examination records match the current filters."
                  />
                ) : (
                  <div className="overflow-x-auto rounded-lg border max-h-[60vh] scrollbar-thin">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-muted/80 backdrop-blur z-10 border-b">
                        <tr>
                          <th className="p-2 text-left">{t('students.title')}</th>
                          <th className="p-2 text-center w-24">{t('classes.title')}</th>
                          <th className="p-2 text-left w-36">{t('subjects.title')}</th>
                          <th className="p-2 text-center w-28">Exam</th>
                          <th className="p-2 text-center w-20">{t('grades.score')}</th>
                          <th className="p-2 text-center w-16">Grade</th>
                          <th className="p-2 text-left">Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {schoolWideScores.map(({ es, student, cls, sub }) => (
                          <tr key={es.id} className="border-b last:border-b-0 hover:bg-muted/15">
                            <td className="p-2 font-medium">
                              {student?.student.khmerName ?? '—'}
                              <span className="block text-[10px] text-muted-foreground font-mono">
                                {student?.student.studentCode}
                              </span>
                            </td>
                            <td className="p-2 text-center">{cls ? classLabel(cls) : '—'}</td>
                            <td className="p-2 truncate">
                              {sub ? (language === 'km' ? sub.nameKm : sub.nameEn) : '—'}
                            </td>
                            <td className="p-2 text-center text-[10px] text-muted-foreground">
                              {t(`grades.examTypes.${es.examType}`)} ·{' '}
                              {(() => {
                                const period = cls?.assessmentPeriods.find(
                                  (item) => item.id === es.termOrMonth,
                                );
                                return period
                                  ? language === 'km'
                                    ? period.nameKm
                                    : period.nameEn
                                  : es.termOrMonth;
                              })()}
                            </td>
                            <td className="p-2 text-center font-bold">{es.score}</td>
                            <td className="p-2 text-center">
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold border ${gradeColor(es.grade)}`}
                              >
                                {es.grade}
                              </span>
                            </td>
                            <td className="p-2 text-muted-foreground truncate">
                              {es.comments || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
