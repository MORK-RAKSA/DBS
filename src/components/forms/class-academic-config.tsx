import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { useCollection } from '@/hooks/use-data';
import { getDb } from '@/services/runtime';
import { canConfigureClass, saveClassAssessmentPeriods } from '@/services/class-academics';
import { classLabel } from '@/lib/school-labels';
import { addDaysOnly, formatDate } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import { uuid } from '@/lib/id';
import type { ClassAssessmentPeriod } from '@/types/domain';

export function ClassAcademicConfig({
  classId,
  onClose,
}: {
  classId: string;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const classes = useCollection('classes');
  const years = useCollection('academicYears');
  const cls = classes.find((item) => item.id === classId)!;
  const year = years.find((item) => item.id === cls?.academicYearId);
  const language = i18n.language.startsWith('km') ? 'km' : 'en';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ClassAssessmentPeriod[]>(cls?.assessmentPeriods ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = cls && canConfigureClass(getDb(), classId);
  function add(kind: 'TERM' | 'SEMESTER' = 'TERM') {
    setDraft((items) => [
      ...items,
      {
        id: uuid(),
        kind,
        nameKm: '',
        nameEn: '',
        startDate: year?.startDate ?? '',
        endDate: year?.endDate ?? '',
      },
    ]);
  }
  function twoSemesters() {
    if (!year) return;
    const days = Math.floor((Date.parse(year.endDate) - Date.parse(year.startDate)) / 86400000);
    const middle = addDaysOnly(year.startDate, Math.floor(days / 2));
    setDraft([
      ...draft.filter((item) => item.kind === 'TERM'),
      ...[1, 2].map((number) => ({
        id: draft.filter((item) => item.kind === 'SEMESTER')[number - 1]?.id ?? uuid(),
        kind: 'SEMESTER' as const,
        nameKm: `ឆមាសទី${number === 1 ? '១' : '២'}`,
        nameEn: `Semester ${number}`,
        startDate: number === 1 ? year.startDate : addDaysOnly(middle, 1),
        endDate: number === 1 ? middle : year.endDate,
      })),
    ]);
  }
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await saveClassAssessmentPeriods(getDb(), classId, draft);
      toast.success(t('common.savedLocally'));
      setEditing(false);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <DialogContent wide>
      <DialogHeader>
        <DialogTitle>
          {t('academics.title')} · {cls ? classLabel(cls) : ''}
        </DialogTitle>
      </DialogHeader>
      <p className="text-sm text-muted-foreground">{t('academics.hint')}</p>
      {year ? (
        <p className="text-xs text-muted-foreground">
          {year.label} · {formatDate(year.startDate, language)} –{' '}
          {formatDate(year.endDate, language)}
        </p>
      ) : null}
      {editing ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => add()}>
              <Plus className="size-4" />
              {t('academics.add')}
            </Button>
            <Button size="sm" variant="outline" onClick={twoSemesters}>
              <CalendarDays className="size-4" />
              {t('academics.twoSemesters')}
            </Button>
          </div>
          {draft.map((item, index) => {
            const change = (patch: Partial<ClassAssessmentPeriod>) =>
              setDraft((items) =>
                items.map((value, i) => (i === index ? { ...value, ...patch } : value)),
              );
            return (
              <div key={item.id} className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2">
                <Select
                  value={item.kind}
                  onValueChange={(kind) => change({ kind: kind as 'TERM' | 'SEMESTER' })}
                >
                  <SelectTrigger aria-label={t('academics.type')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TERM">{t('academics.term')}</SelectItem>
                    <SelectItem value="SEMESTER">{t('academics.semester')}</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-self-end"
                  aria-label={t('common.remove')}
                  onClick={() => setDraft((items) => items.filter((_, i) => i !== index))}
                >
                  <Trash2 className="size-4" />
                </Button>
                <label className="text-xs">
                  {t('academics.nameKm')}
                  <Input
                    value={item.nameKm}
                    onChange={(event) => change({ nameKm: event.target.value })}
                  />
                </label>
                <label className="text-xs">
                  {t('academics.nameEn')}
                  <Input
                    value={item.nameEn}
                    onChange={(event) => change({ nameEn: event.target.value })}
                  />
                </label>
                <label className="text-xs">
                  {t('calendar.startDate')}
                  <Input
                    type="date"
                    min={year?.startDate}
                    max={year?.endDate}
                    value={item.startDate}
                    onChange={(event) => change({ startDate: event.target.value })}
                  />
                </label>
                <label className="text-xs">
                  {t('calendar.endDate')}
                  <Input
                    type="date"
                    min={item.startDate}
                    max={year?.endDate}
                    value={item.endDate}
                    onChange={(event) => change({ endDate: event.target.value })}
                  />
                </label>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {cls?.assessmentPeriods.length ? (
            cls.assessmentPeriods.map((item) => (
              <div key={item.id} className="rounded-xl border p-3">
                <p className="text-sm font-semibold">
                  {language === 'km' ? item.nameKm : item.nameEn}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t(item.kind === 'TERM' ? 'academics.term' : 'academics.semester')} ·{' '}
                  {formatDate(item.startDate, language)} – {formatDate(item.endDate, language)}
                </p>
              </div>
            ))
          ) : (
            <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
              {t('academics.none')}
            </p>
          )}
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.close')}
        </Button>
        {allowed ? (
          editing ? (
            <Button onClick={() => void save()} loading={busy}>
              {t('common.save')}
            </Button>
          ) : (
            <Button
              onClick={() => {
                setDraft(cls.assessmentPeriods);
                setEditing(true);
              }}
            >
              <Pencil className="size-4" />
              {t('common.edit')}
            </Button>
          )
        ) : null}
      </DialogFooter>
    </DialogContent>
  );
}
