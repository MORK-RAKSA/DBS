import { useRef, useState } from 'react';
import { FileUp, Upload, ClipboardPaste } from 'lucide-react';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getDb } from '@/services/runtime';
import { classLabel } from '@/lib/school-labels';
import { useSchool, useSelectedAcademicYear } from '@/hooks/use-data';
import { errorMessage } from '@/lib/utils';
import type {
  RosterImportPlan,
  RosterImportResult,
  RosterImportSheet,
} from '@/services/imports/roster-import';

/** Import students from the official Don Bosco class-roster workbook (.xlsx / .csv / pasted text). */
export function StudentImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const year = useSelectedAcademicYear();
  const school = useSchool();
  const input = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<RosterImportPlan | null>(null);
  const [fileName, setFileName] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [result, setResult] = useState<RosterImportResult | null>(null);

  function reset() {
    setPlan(null);
    setFileName('');
    setPastedText('');
    setShowPaste(false);
    setResult(null);
    setProgress(null);
    if (input.current) input.current.value = '';
  }

  async function pickFiles(files: FileList) {
    setBusy(true);
    setResult(null);
    try {
      const [{ default: XLSX }, importer] = await Promise.all([
        import('xlsx-js-style'),
        import('@/services/imports/roster-import'),
      ]);
      const allSheets: RosterImportSheet[] = [];
      const names: string[] = [];
      for (const file of Array.from(files)) {
        names.push(file.name);
        if (file.name.toLowerCase().endsWith('.csv')) {
          const text = await file.text();
          allSheets.push(...importer.parseRosterCsvText(text, file.name));
        } else {
          const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
          allSheets.push(...importer.parseRosterWorkbook(workbook));
        }
      }
      setPlan(importer.planRosterImport(allSheets, getDb().list('students')));
      setFileName(names.join(', '));
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function parsePasted() {
    if (!pastedText.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const importer = await import('@/services/imports/roster-import');
      const sheets = importer.parseRosterCsvText(pastedText, 'Pasted CSV');
      setPlan(importer.planRosterImport(sheets, getDb().list('students')));
      setFileName('Pasted CSV');
      setShowPaste(false);
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!plan || !year) return;
    setBusy(true);
    try {
      const { runRosterImport } = await import('@/services/imports/roster-import');
      const outcome = await runRosterImport(getDb(), plan, {
        academicYearId: year.id,
        enrollmentDate: year.startDate,
        codePrefix: school?.studentCodePrefix ?? 'DBT',
        onProgress: (done, total) => setProgress([done, total]),
      });
      setResult(outcome);
      toast.success(
        `Imported ${outcome.created} students${
          outcome.classesCreated ? ` (${outcome.classesCreated} classes created)` : ''
        }`,
      );
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const label = (grade: number | null, section: string | null) =>
    grade == null || !section ? '—' : classLabel({ gradeNumber: grade, label: section });

  const validSheetsCount =
    plan?.sheets.filter((s) => s.gradeNumber != null && s.classLabel).length ?? 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (busy) return;
        if (!value) reset();
        onOpenChange(value);
      }}
    >
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle>Import students · {year?.label ?? ''}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            Choose the official Don Bosco class-roster file (<code>.xlsx</code>, <code>.xls</code>,
            or <code>.csv</code>) or paste CSV text directly. Missing classes (Grades 1–12 and
            KD1–KD3) are created automatically, and students are enrolled in the selected academic
            year.
          </p>

          <input
            ref={input}
            type="file"
            multiple
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(event) => {
              const files = event.target.files;
              if (files && files.length > 0) void pickFiles(files);
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => input.current?.click()}
              loading={busy && !plan}
            >
              <FileUp className="size-4" />
              {fileName || 'Choose Excel / CSV file(s)…'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowPaste((prev) => !prev)}
              disabled={busy}
            >
              <ClipboardPaste className="size-4" />
              {showPaste ? 'Hide paste box' : 'Paste CSV text'}
            </Button>
          </div>

          {showPaste ? (
            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <Textarea
                rows={6}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste CSV roster rows here (including បញ្ជីរាយនាមសិស្ស ... header lines)..."
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  onClick={() => void parsePasted()}
                  disabled={!pastedText.trim() || busy}
                >
                  Preview pasted data
                </Button>
              </div>
            </div>
          ) : null}

          {plan && !result ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-3">
                <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
                  {plan.ready.length} students ready to import
                </span>
                <span className="rounded-md bg-muted px-2.5 py-1 font-medium">
                  {validSheetsCount} classes detected
                </span>
                {plan.ready.some((r) => r.warnings.length) ? (
                  <span className="rounded-md bg-sky-50 px-2.5 py-1 font-medium text-sky-700">
                    {plan.ready.filter((r) => r.warnings.length).length} get a new ID (clash)
                  </span>
                ) : null}
                <span
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    plan.rejected.length ? 'bg-amber-50 text-amber-700' : 'bg-muted'
                  }`}
                >
                  {plan.rejected.length} skipped
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-left">
                    <tr>
                      <th className="px-2 py-1.5">Sheet / Section</th>
                      <th className="px-2 py-1.5">Class</th>
                      <th className="px-2 py-1.5 text-right">Ready</th>
                      <th className="px-2 py-1.5 text-right">Skipped</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.sheets.map((sheet, idx) => {
                      const skipped = sheet.rows.filter((r) => r.errors.length > 0).length;
                      return (
                        <tr key={`${sheet.sheet}-${idx}`} className="border-t">
                          <td className="px-2 py-1">{sheet.sheet}</td>
                          <td className="px-2 py-1">
                            {sheet.problem ? (
                              <span className="text-destructive">{sheet.problem}</span>
                            ) : (
                              label(sheet.gradeNumber, sheet.classLabel)
                            )}
                          </td>
                          <td className="px-2 py-1 text-right">{sheet.rows.length - skipped}</td>
                          <td className="px-2 py-1 text-right">{skipped}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {plan.rejected.length > 0 ? (
                <div className="max-h-40 overflow-y-auto rounded-md border border-amber-200 bg-amber-50/50 p-2 text-xs">
                  <p className="mb-1 font-semibold text-amber-800">Skipped rows</p>
                  <ul className="space-y-0.5">
                    {plan.rejected.map((row) => (
                      <li key={`${row.sheet}-${row.line}`}>
                        <span className="font-medium">
                          {row.sheet} · row {row.line}
                        </span>{' '}
                        {row.khmerName} — {row.errors.join('; ')}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {plan.ready.some((r) => r.warnings.length) ? (
                <div className="max-h-32 overflow-y-auto rounded-md border border-sky-200 bg-sky-50/50 p-2 text-xs">
                  <p className="mb-1 font-semibold text-sky-800">
                    ID clashes (imported with a new ID)
                  </p>
                  <ul className="space-y-0.5">
                    {plan.ready
                      .filter((r) => r.warnings.length)
                      .map((row) => (
                        <li key={`${row.sheet}-${row.line}`}>
                          <span className="font-medium">
                            {row.sheet} · row {row.line}
                          </span>{' '}
                          {row.khmerName} — {row.warnings.join('; ')}
                        </li>
                      ))}
                  </ul>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2">
                {progress ? (
                  <span className="mr-auto text-xs text-muted-foreground">
                    {progress[0]} / {progress[1]}
                  </span>
                ) : null}
                <Button variant="outline" onClick={reset} disabled={busy}>
                  Cancel
                </Button>
                <Button
                  onClick={() => void confirm()}
                  loading={busy}
                  disabled={!plan.ready.length && !validSheetsCount}
                >
                  <Upload className="size-4" />
                  Import {plan.ready.length} students
                </Button>
              </div>
            </div>
          ) : null}

          {result ? (
            <div className="space-y-3">
              <p className="rounded-md bg-emerald-50 p-3 font-medium text-emerald-700">
                Imported {result.created} students
                {result.classesCreated ? ` and created ${result.classesCreated} new classes` : ''}.
              </p>
              {result.failed.length > 0 ? (
                <div className="max-h-40 overflow-y-auto rounded-md border border-destructive/30 p-2 text-xs">
                  <p className="mb-1 font-semibold text-destructive">
                    {result.failed.length} failed
                  </p>
                  <ul className="space-y-0.5">
                    {result.failed.map(({ row, message }) => (
                      <li key={`${row.sheet}-${row.line}`}>
                        {row.sheet} · row {row.line} {row.khmerName} — {message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="flex justify-end">
                <Button
                  onClick={() => {
                    reset();
                    onOpenChange(false);
                  }}
                >
                  Done
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
