import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarRange, Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FormGrid } from '@/components/forms/field';
import { Badge } from '@/components/ui/primitives';
import { EmptyState } from '@/components/feedback/empty-state';
import { useAcademicYears, useCollection, useSchool } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb, saveSchoolProfile } from '@/services/runtime';
import { formatDate, generateAcademicYearLabel } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import { uuid } from '@/lib/id';
import type { AcademicYearStatus, EntityOf, Term } from '@/types/domain';

export function AcademicYearsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const years = useAcademicYears();
  const school = useSchool();
  const classes = useCollection('classes');
  const enrollments = useCollection('studentEnrollments');
  const { can } = usePermissions();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EntityOf<'academicYears'> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function makeCurrent(year: EntityOf<'academicYears'>) {
    setBusyId(year.id);
    try {
      await saveSchoolProfile({ currentAcademicYearId: year.id });
      await getDb().repos.academicYears.update(year.id, { status: 'ACTIVE' });
      toast.success(t('years.setActive'));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title={t('years.title')}
        subtitle={t('years.subtitle')}
        actions={
          can('ACADEMIC_YEAR_MANAGE') ? (
            <Button onClick={() => { setEditing(null); setOpen(true); }}>
              <Plus className="size-4" />
              {t('years.add')}
            </Button>
          ) : null
        }
      />

      {years.length === 0 ? (
        <EmptyState
          title={t('years.noYears')}
          description={t('years.dateRangeHint')}
          action={
            can('ACADEMIC_YEAR_MANAGE') ? (
              <Button onClick={() => setOpen(true)}>{t('years.add')}</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {years.map((year) => {
            const isCurrent = school?.currentAcademicYearId === year.id;
            return (
              <Card key={year.id} className={isCurrent ? 'border-primary/50 ring-1 ring-primary/20' : undefined}>
                <CardHeader className="flex-row items-start justify-between space-y-0">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      {year.label}
                      {isCurrent ? <Badge variant="success">{t('years.current')}</Badge> : null}
                    </CardTitle>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatDate(year.startDate, language)} – {formatDate(year.endDate, language)}
                    </p>
                  </div>
                  <Badge variant={year.status === 'ACTIVE' ? 'success' : year.status === 'CLOSED' ? 'muted' : 'info'}>
                    {t(`status.${year.status}`)}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <CalendarRange className="size-3.5" />
                      {t('years.classCount', { count: classes.filter((item) => item.academicYearId === year.id).length })}
                    </span>
                    <span>
                      {t('years.enrollmentCount', {
                        count: enrollments.filter((item) => item.academicYearId === year.id).length,
                      })}
                    </span>
                  </div>

                  {year.terms.length > 0 ? (
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('years.terms')}</p>
                      <ul className="space-y-1 text-xs">
                        {year.terms.map((term) => (
                          <li key={term.id} className="flex justify-between gap-2 rounded bg-muted/40 px-2 py-1">
                            <span className="truncate">{language === 'km' ? term.nameKm : term.nameEn}</span>
                            <span className="shrink-0 text-muted-foreground">
                              {formatDate(term.startDate, language)} – {formatDate(term.endDate, language)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('years.addTerm')}</p>
                  )}

                  {can('ACADEMIC_YEAR_MANAGE') ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {!isCurrent ? (
                        <Button size="sm" variant="outline" onClick={() => void makeCurrent(year)} loading={busyId === year.id}>
                          <Check className="size-3.5" />
                          {t('years.setActive')}
                        </Button>
                      ) : null}
                      <Button size="sm" variant="ghost" onClick={() => { setEditing(year); setOpen(true); }}>
                        <Pencil className="size-3.5" />
                        {t('common.edit')}
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        {open ? <YearForm year={editing} onClose={() => setOpen(false)} /> : null}
      </Dialog>
    </div>
  );
}

function YearForm({ year, onClose }: { year: EntityOf<'academicYears'> | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [startDate, setStartDate] = useState(year?.startDate ?? '');
  const [endDate, setEndDate] = useState(year?.endDate ?? '');
  const [status, setStatus] = useState<AcademicYearStatus>(year?.status ?? 'PLANNED');
  const [terms, setTerms] = useState<Term[]>(year?.terms ?? []);
  const [notes, setNotes] = useState(year?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label = generateAcademicYearLabel(startDate, endDate);
  const valid = Boolean(startDate && endDate && endDate > startDate);

  function addTerm() {
    setTerms((value) => [
      ...value,
      {
        id: uuid(),
        nameKm: value.length === 0 ? 'ឆមាសទី១' : 'ឆមាសទី២',
        nameEn: value.length === 0 ? 'Semester 1' : 'Semester 2',
        startDate: startDate || '',
        endDate: endDate || '',
      },
    ]);
  }

  function updateTerm(id: string, patchValue: Partial<Term>) {
    setTerms((value) => value.map((term) => (term.id === id ? { ...term, ...patchValue } : term)));
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      const payload = { label, startDate, endDate, status, terms, notes };
      if (year) {
        await db.repos.academicYears.update(year.id, payload);
      } else {
        const created = await db.repos.academicYears.create(payload);
        if (!db.school()?.currentAcademicYearId) {
          await db.repos.school.update(db.school()!.id, { currentAcademicYearId: created.id });
        }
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
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle>{year ? t('years.edit') : t('years.add')}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4">
        <FormGrid>
          <Field label={t('years.startDate')} required>
            <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </Field>
          <Field label={t('years.endDate')} required>
            <Input type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          </Field>
        </FormGrid>
        <div className="rounded-md border bg-muted/30 px-3 py-2">
          <p className="text-[11px] text-muted-foreground">{t('setup.yearAutoLabel')}</p>
          <p className="text-sm font-semibold">{label || '—'}</p>
        </div>
        <Field label={t('years.status')}>
          <div className="flex gap-2">
            {(['PLANNED', 'ACTIVE', 'CLOSED'] as AcademicYearStatus[]).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setStatus(option)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  status === option ? 'border-primary bg-primary/10 text-primary' : 'hover:border-primary/40'
                }`}
              >
                {t(`years.${option === 'PLANNED' ? 'planned' : option === 'ACTIVE' ? 'active' : 'closed'}`)}
              </button>
            ))}
          </div>
        </Field>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">{t('years.terms')}</p>
            <Button type="button" size="sm" variant="outline" onClick={addTerm} disabled={!valid}>
              <Plus className="size-3.5" />
              {t('years.addTerm')}
            </Button>
          </div>
          {terms.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t('common.optional')}</p>
          ) : (
            <div className="space-y-2">
              {terms.map((term) => (
                <div key={term.id} className="grid gap-2 rounded-md border p-2 sm:grid-cols-[1fr_1fr_auto_auto_auto]">
                  <Input value={term.nameKm} onChange={(event) => updateTerm(term.id, { nameKm: event.target.value })} placeholder={t('years.termNameKm')} />
                  <Input value={term.nameEn} onChange={(event) => updateTerm(term.id, { nameEn: event.target.value })} placeholder={t('years.termNameEn')} />
                  <Input type="date" value={term.startDate} onChange={(event) => updateTerm(term.id, { startDate: event.target.value })} />
                  <Input type="date" value={term.endDate} onChange={(event) => updateTerm(term.id, { endDate: event.target.value })} />
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setTerms((value) => value.filter((item) => item.id !== term.id))}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <Field label={t('common.notes')}>
          <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <p className="text-[11px] text-muted-foreground">{t('years.dateRangeHint')}</p>
        {error ? <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
        <Button onClick={submit} loading={busy} disabled={!valid}>{t('common.save')}</Button>
      </DialogFooter>
    </DialogContent>
  );
}
