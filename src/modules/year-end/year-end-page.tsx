import { gradeLabel, classLabel } from '@/lib/school-labels';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CheckCircle2, CloudUpload, GraduationCap, Play, ShieldCheck } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge, Checkbox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/primitives';
import { EmptyState } from '@/components/feedback/empty-state';
import { useAcademicYears, useClassesForYear, useCurrentAcademicYear, useStudentRows } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb, getStore, runtimeInfo } from '@/services/runtime';
import { uploadBackupToDrive } from '@/services/backup';
import { applyYearEnd, type YearEndDraftDecision } from '@/services/year-end';
import { GRADES } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { PromotionOutcome } from '@/types/domain';

const OUTCOMES: PromotionOutcome[] = ['PROMOTED', 'REPEATING', 'GRADUATED', 'TRANSFERRED', 'WITHDRAWN'];

interface Decision {
  outcome: PromotionOutcome;
  toGrade: number | null;
  toClassId: string | null;
  note: string;
}

export function YearEndPage() {
  const { t } = useTranslation();
  const years = useAcademicYears();
  const current = useCurrentAcademicYear();
  const { can } = usePermissions();
  const [closingYearId, setClosingYearId] = useState(current?.id ?? years[0]?.id ?? '');
  const [nextYearId, setNextYearId] = useState('');
  const rows = useStudentRows(closingYearId);
  const nextClasses = useClassesForYear(nextYearId);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [backupVerified, setBackupVerified] = useState(false);
  const [adminConfirmed, setAdminConfirmed] = useState(false);

  async function handleBackupToDrive() {
    setBackingUp(true);
    try {
      const store = getStore();
      const info = runtimeInfo();
      const res = await uploadBackupToDrive(store, {
        appVersion: '1.0.0',
        deviceId: info.deviceId,
      });
      setBackupVerified(true);
      toast.success(
        `Year records backed up and verified in Google Drive: backups/${res.fileName.replace(/\.smsbackup$/, '')}.db.enc`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBackingUp(false);
    }
  }

  const enrolled = useMemo(
    () => rows.filter((row) => row.enrollment && row.enrollment.academicYearId === closingYearId),
    [rows, closingYearId],
  );

  const summary = useMemo(() => {
    const counts: Record<PromotionOutcome, number> = {
      PROMOTED: 0,
      REPEATING: 0,
      GRADUATED: 0,
      TRANSFERRED: 0,
      WITHDRAWN: 0,
    };
    for (const row of enrolled) {
      const decision = decisions[row.student.id];
      if (decision) counts[decision.outcome] += 1;
    }
    return counts;
  }, [enrolled, decisions]);

  const decidedCount = enrolled.filter((row) => decisions[row.student.id]).length;
  const requiresNext = Object.values(decisions).some(
    (decision) => decision.outcome === 'PROMOTED' || decision.outcome === 'REPEATING',
  );

  function defaultDecision(grade: number): Decision {
    return grade >= 12
      ? { outcome: 'GRADUATED', toGrade: null, toClassId: null, note: '' }
      : { outcome: 'PROMOTED', toGrade: Math.min(12, grade + 1), toClassId: null, note: '' };
  }

  function loadStudents() {
    const next: Record<string, Decision> = {};
    for (const row of enrolled) {
      next[row.student.id] = defaultDecision(row.enrollment?.gradeNumber ?? 1);
    }
    setDecisions(next);
    setLoaded(true);
  }

  function patchDecision(studentId: string, patchValue: Partial<Decision>) {
    setDecisions((value) => ({
      ...value,
      [studentId]: {
        ...(value[studentId] ?? { outcome: 'PROMOTED', toGrade: null, toClassId: null, note: '' }),
        ...patchValue,
      },
    }));
  }

  async function apply() {
    setBusy(true);
    try {
      const db = getDb();
      const drafts: YearEndDraftDecision[] = [];
      for (const row of enrolled) {
        const decision = decisions[row.student.id];
        if (!decision) continue;
        drafts.push({
          studentId: row.student.id,
          fromGrade: row.enrollment?.gradeNumber ?? 1,
          fromClassId: row.enrollment?.classId ?? null,
          outcome: decision.outcome,
          toGrade: decision.toGrade,
          toClassId: decision.toClassId,
          note: decision.note,
        });
      }
      const result = await applyYearEnd(db, {
        academicYearId: closingYearId,
        nextAcademicYearId: nextYearId || null,
        decisions: drafts,
      });
      toast.success(t('yearEnd.applied', { count: Object.values(result.summary).reduce((a, b) => a + b, 0) }));
      setConfirmOpen(false);
      setLoaded(false);
      setDecisions({});
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const canApply =
    can('ACADEMIC_YEAR_CLOSE') &&
    loaded &&
    enrolled.length > 0 &&
    decidedCount === enrolled.length &&
    (!requiresNext || Boolean(nextYearId));

  return (
    <div>
      <PageHeader title={t('yearEnd.title')} subtitle={t('yearEnd.subtitle')} />

      {/* Google Drive Backup Verification Card */}
      <Card className="mb-4 border-primary/20 bg-primary/5">
        <CardContent className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" />
              <h3 className="text-sm font-semibold">Google Drive Backup Verification</h3>
              {backupVerified ? (
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 className="size-3" />
                  Verified
                </Badge>
              ) : (
                <Badge variant="outline" className="text-warning border-warning/40">
                  Backup Recommended
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Before archiving historical records (attendance, examination scores, and schedules), verify a complete encrypted backup to Google Drive. Student and teacher profiles will remain accessible.
            </p>
          </div>
          <Button
            variant={backupVerified ? 'outline' : 'default'}
            size="sm"
            onClick={() => void handleBackupToDrive()}
            loading={backingUp}
            className="shrink-0 gap-1.5"
          >
            <CloudUpload className="size-4" />
            {backupVerified ? 'Re-verify Backup' : 'Back up to Google Drive'}
          </Button>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader><CardTitle className="text-sm">{t('yearEnd.selectYear')}</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-muted-foreground">{t('yearEnd.selectYear')}</p>
            <Select
              value={closingYearId}
              onValueChange={(value) => {
                setClosingYearId(value);
                setDecisions({});
                setLoaded(false);
              }}
            >
              <SelectTrigger><SelectValue placeholder={t('yearEnd.selectYear')} /></SelectTrigger>
              <SelectContent>
                {years.map((year) => (
                  <SelectItem key={year.id} value={year.id}>{year.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-muted-foreground">{t('yearEnd.nextYear')}</p>
            <Select value={nextYearId} onValueChange={setNextYearId}>
              <SelectTrigger><SelectValue placeholder={t('yearEnd.nextYear')} /></SelectTrigger>
              <SelectContent>
                {years
                  .filter((year) => year.id !== closingYearId)
                  .map((year) => (
                    <SelectItem key={year.id} value={year.id}>{year.label}</SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end">
            <Button variant="outline" onClick={loadStudents} disabled={!closingYearId || enrolled.length === 0}>
              {t('yearEnd.loadStudents')}
            </Button>
          </div>
          <div className="flex items-end justify-start lg:justify-end">
            <Button onClick={() => setConfirmOpen(true)} disabled={!canApply}>
              <Play className="size-4" />
              {t('yearEnd.apply')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {enrolled.length === 0 ? (
        <EmptyState title={t('yearEnd.noStudents')} description={t('years.noYears')} />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {OUTCOMES.map((outcome) => (
              <div key={outcome} className="rounded-lg border bg-card p-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{t(`yearEnd.outcomes.${outcome}`)}</p>
                <p className="text-xl font-semibold">{summary[outcome]}</p>
              </div>
            ))}
          </div>

          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="info">{t('yearEnd.progress', { decided: decidedCount, total: enrolled.length })}</Badge>
            {requiresNext && !nextYearId ? (
              <Badge variant="destructive">{t('yearEnd.nextYear')}</Badge>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={() =>
                setDecisions((value) => {
                  const next = { ...value };
                  for (const row of enrolled) {
                    if (!next[row.student.id]) {
                      next[row.student.id] = defaultDecision(row.enrollment?.gradeNumber ?? 1);
                    }
                  }
                  return next;
                })
              }
            >
              {t('yearEnd.setAllPromoted')}
            </Button>
          </div>

          <Card>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead>{t('students.title')}</TableHead>
                    <TableHead>{t('yearEnd.selectYear')}</TableHead>
                    <TableHead>{t('yearEnd.outcome')}</TableHead>
                    <TableHead>{t('yearEnd.nextGrade')}</TableHead>
                    <TableHead>{t('yearEnd.nextClass')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {enrolled.map((row) => {
                    const decision = decisions[row.student.id] ?? defaultDecision(row.enrollment?.gradeNumber ?? 1);
                    const needsPlacement = decision.outcome === 'PROMOTED' || decision.outcome === 'REPEATING';
                    return (
                      <TableRow key={row.student.id}>
                        <TableCell>
                          <p className="font-medium">{row.student.khmerName}</p>
                          <p className="text-[11px] text-muted-foreground">{row.student.studentCode}</p>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {gradeLabel(row.enrollment?.gradeNumber ?? '—')}
                          {row.schoolClass ? ` · ${row.schoolClass.label}` : ''}
                        </TableCell>
                        <TableCell>
                          <Select
                            value={decision.outcome}
                            onValueChange={(value) => {
                              const outcome = value as PromotionOutcome;
                              patchDecision(row.student.id, {
                                outcome,
                                toGrade:
                                  outcome === 'PROMOTED'
                                    ? Math.min(12, (row.enrollment?.gradeNumber ?? 1) + 1)
                                    : outcome === 'REPEATING'
                                      ? row.enrollment?.gradeNumber ?? 1
                                      : null,
                                toClassId: outcome === 'PROMOTED' || outcome === 'REPEATING' ? decision.toClassId : null,
                              });
                            }}
                          >
                            <SelectTrigger className="h-8 w-[136px] text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {OUTCOMES.filter(
                                (outcome) =>
                                  outcome !== 'GRADUATED' || (row.enrollment?.gradeNumber ?? 0) === 12,
                              ).map((outcome) => (
                                <SelectItem key={outcome} value={outcome}>
                                  {t(`yearEnd.outcomes.${outcome}`)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          {needsPlacement ? (
                            <Select
                              value={String(decision.toGrade ?? '')}
                              onValueChange={(value) => patchDecision(row.student.id, { toGrade: Number(value), toClassId: null })}
                            >
                              <SelectTrigger className="h-8 w-[96px] text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {GRADES.map((grade) => (
                                  <SelectItem key={grade} value={String(grade)}>
                                    {gradeLabel(grade)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {needsPlacement ? (
                            <Select
                              value={decision.toClassId ?? 'none'}
                              onValueChange={(value) => patchDecision(row.student.id, { toClassId: value === 'none' ? null : value })}
                            >
                              <SelectTrigger className="h-8 w-[116px] text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">{t('common.none')}</SelectItem>
                                {nextClasses
                                  .filter((item) => !decision.toGrade || item.gradeNumber === decision.toGrade)
                                  .map((item) => (
                                    <SelectItem key={item.id} value={item.id}>
                                      {classLabel(item)}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </Card>
          <p className={cn('mt-2 text-[11px]', decidedCount < enrolled.length ? 'text-warning' : 'text-muted-foreground')}>
            {decidedCount < enrolled.length ? t('yearEnd.incomplete') : t('yearEnd.history')}
          </p>
        </>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('yearEnd.confirmTitle')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">{t('yearEnd.confirmBody')}</p>
            <div className="space-y-1 rounded-md border bg-muted/30 p-3 text-xs">
              {OUTCOMES.filter((outcome) => summary[outcome] > 0).map((outcome) => (
                <div key={outcome} className="flex justify-between">
                  <span>{t(`yearEnd.outcomes.${outcome}`)}</span>
                  <span className="font-semibold">{summary[outcome]}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <GraduationCap className="size-4" />
              {years.find((year) => year.id === closingYearId)?.label}
              <ArrowRight className="size-3" />
              {years.find((year) => year.id === nextYearId)?.label ?? '—'}
            </div>
            <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                <Checkbox
                  checked={adminConfirmed}
                  onCheckedChange={(val) => setAdminConfirmed(val === true)}
                  className="mt-0.5"
                />
                <span className="leading-tight font-medium">
                  I confirm that the backup has been verified to Google Drive and authorize archiving attendance, scores, and schedules for this year.
                </span>
              </label>
              {!backupVerified ? (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 pl-6">
                  Tip: It is recommended to click "Back up to Google Drive" above before proceeding.
                </p>
              ) : null}
            </div>
            <p className="text-[11px] text-destructive">{t('yearEnd.applyWarning')}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={busy}>{t('common.cancel')}</Button>
            <Button
              onClick={apply}
              loading={busy}
              disabled={!adminConfirmed}
            >
              {t('common.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
