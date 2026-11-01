import XLSX from 'xlsx-js-style';
import { emptyAddress } from '@/data/cambodia';
import { KHMER_CLASS_LETTERS } from '@/lib/constants';
import { KHMER_MONTHS } from '@/services/exports/export';
import { uuid } from '@/lib/id';
import type { CreateInput } from '@/services/db/repository';
import type { SchoolDatabase } from '@/services/db/database';
import type { Student } from '@/types/domain';

/**
 * Importer for the official Don Bosco class roster workbook (.xlsx / .csv / pasted text).
 * Supports both one-sheet-per-class workbooks and multi-class stacked CSV/sheets.
 * Columns: No | ID | Khmer last | Khmer first | Latin last | Latin first | Sex | Day | Month | Year | Remarks
 */

export interface RosterImportRow {
  sheet: string;
  line: number;
  gradeNumber: number;
  classLabel: string;
  studentCode: string;
  khmerName: string;
  englishName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  notes: string;
  /** Blocking problems — the row will not be imported. */
  errors: string[];
  /** Non-blocking fixes applied while planning (e.g. a clashing ID replaced). */
  warnings: string[];
}

export interface RosterImportSheet {
  sheet: string;
  gradeNumber: number | null;
  classLabel: string | null;
  rows: RosterImportRow[];
  problem?: string;
}

export interface RosterImportPlan {
  sheets: RosterImportSheet[];
  ready: RosterImportRow[];
  rejected: RosterImportRow[];
}

const KHMER_DIGIT_MAP: Record<string, string> = Object.fromEntries(
  '០១២៣៤៥៦៧៨៩'.split('').map((digit, index) => [digit, String(index)]),
);

function clean(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function westernDigits(value: string): string {
  return value.replace(/[០-៩]/g, (digit) => KHMER_DIGIT_MAP[digit] ?? digit);
}

const MONTH_BY_NAME = new Map<string, number>(
  Object.entries(KHMER_MONTHS).map(([number, name]) => [name, Number(number)]),
);

function editDistance(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0]!;
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = previous[j]!;
      previous[j] = Math.min(
        previous[j]! + 1,
        previous[j - 1]! + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[b.length]!;
}

function parseMonth(value: unknown): number | null {
  const text = clean(value).replace(/[:៖.]/g, '');
  if (MONTH_BY_NAME.has(text)) return MONTH_BY_NAME.get(text)!;
  const numeric = Number(westernDigits(text));
  if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 12) return numeric;
  let best: { month: number; distance: number } | null = null;
  for (const [name, month] of MONTH_BY_NAME) {
    const distance = editDistance(text, name);
    if (!best || distance < best.distance) best = { month, distance };
  }
  return best && text.length >= 3 && best.distance <= 2 ? best.month : null;
}

function parseDob(day: unknown, month: unknown, year: unknown): string | null {
  const d = Number(westernDigits(clean(day)));
  const y = Number(westernDigits(clean(year)));
  const m = parseMonth(month);
  if (!Number.isInteger(d) || !Number.isInteger(y) || !m || d < 1 || d > 31 || y < 1900) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseGender(value: unknown): 'MALE' | 'FEMALE' | null {
  const text = clean(value).toLowerCase();
  if (['ប', 'ប្រុស', 'm', 'male'].includes(text)) return 'MALE';
  if (['ស', 'ស្រី', 'f', 'female'].includes(text)) return 'FEMALE';
  return null;
}

/** Khmer class letter (ក, ខ, …) → the Latin letter used by class labels (A, B, …). */
export function khmerLetterToLatin(letter: string): string {
  const index = (KHMER_CLASS_LETTERS as readonly string[]).indexOf(letter);
  return index >= 0 && index < 26 ? String.fromCharCode(65 + index) : letter;
}

function latinLetterToKhmer(letter: string): string {
  const index = letter.toUpperCase().charCodeAt(0) - 65;
  return index >= 0 && index < 26 ? (KHMER_CLASS_LETTERS[index] ?? letter) : letter;
}

/** Works out grade + section from the sheet title row, falling back to the sheet name. */
export function detectGradeAndClass(
  title: string,
  sheetName: string,
): { gradeNumber: number; classLabel: string } | null {
  const text = westernDigits(clean(title));
  const section = text.match(/[˝"“”']\s*([^\s˝"“”']+)/)?.[1] ?? '';
  const sectionLetter = section ? khmerLetterToLatin(section) : '';

  if (text.includes('មត្តេយ្យ')) {
    const level = Number(text.match(/(\d)\s*[˝"“”']/)?.[1] ?? text.match(/(\d)/)?.[1]);
    if (level >= 1 && level <= 3 && sectionLetter) {
      return { gradeNumber: level - 4, classLabel: sectionLetter };
    }
  } else {
    const grade = Number(text.match(/ថ្នាក់ទី\s*(\d{1,2})/)?.[1]);
    if (grade >= 1 && grade <= 12 && sectionLetter) {
      return { gradeNumber: grade, classLabel: sectionLetter };
    }
  }

  const name = sheetName.trim().toUpperCase();
  const kd = name.match(/^(?:KG|KD)\s*([123])\s*([A-Z])$/);
  if (kd) return { gradeNumber: Number(kd[1]) - 4, classLabel: kd[2]! };
  const grade = name.match(/^(\d{1,2})\s*([A-Z])$/);
  if (grade && Number(grade[1]) >= 1 && Number(grade[1]) <= 12) {
    return { gradeNumber: Number(grade[1]), classLabel: grade[2]! };
  }
  return null;
}

function formatSectionSheetName(
  fallbackName: string,
  detected: { gradeNumber: number; classLabel: string },
  multipleInSheet: boolean,
): string {
  if (!multipleInSheet) return fallbackName;
  if (detected.gradeNumber < 0) {
    return `KD${detected.gradeNumber + 4}${detected.classLabel}`;
  }
  return `${detected.gradeNumber}${detected.classLabel}`;
}

function parseSheetAoa(sheetName: string, aoa: unknown[][]): RosterImportSheet[] {
  // Find all banner rows containing បញ្ជីរាយនាម to support stacked multi-class sheets/CSVs
  const bannerIndices: number[] = [];
  for (let i = 0; i < aoa.length; i += 1) {
    const row = aoa[i] ?? [];
    const hasBanner = row.some((cell) => clean(cell).includes('បញ្ជីរាយនាម'));
    if (hasBanner) bannerIndices.push(i);
  }

  if (bannerIndices.length <= 1) {
    const headerIndex = aoa.findIndex((row) => clean(row?.[0]).toLowerCase() === 'no');
    const titleCell =
      bannerIndices.length === 1
        ? (aoa[bannerIndices[0]!] ?? []).map(clean).find((c) => c.includes('បញ្ជីរាយនាម')) ?? ''
        : '';
    const detected = detectGradeAndClass(titleCell, sheetName);

    if (headerIndex < 0 || !detected) {
      return [
        {
          sheet: sheetName,
          gradeNumber: null,
          classLabel: null,
          rows: [],
          problem:
            headerIndex < 0
              ? 'Could not find the "No / ID / name" header row.'
              : 'Could not tell the grade and class from the title or sheet name.',
        },
      ];
    }

    return [
      {
        sheet: sheetName,
        gradeNumber: detected.gradeNumber,
        classLabel: detected.classLabel,
        rows: extractRowsFromRange(
          sheetName,
          aoa,
          headerIndex + 1,
          aoa.length,
          detected,
        ),
      },
    ];
  }

  // Multiple stacked class sections in a single sheet / CSV
  const results: RosterImportSheet[] = [];
  for (let b = 0; b < bannerIndices.length; b += 1) {
    const startIdx = bannerIndices[b]!;
    const endIdx = b + 1 < bannerIndices.length ? bannerIndices[b + 1]! : aoa.length;
    const titleCell =
      (aoa[startIdx] ?? []).map(clean).find((c) => c.includes('បញ្ជីរាយនាម')) ?? '';
    const detected = detectGradeAndClass(titleCell, sheetName);

    let headerIndex = -1;
    for (let k = startIdx; k < endIdx; k += 1) {
      if (clean(aoa[k]?.[0]).toLowerCase() === 'no') {
        headerIndex = k;
        break;
      }
    }

    if (headerIndex < 0 || !detected) {
      results.push({
        sheet: `${sheetName}#${b + 1}`,
        gradeNumber: null,
        classLabel: null,
        rows: [],
        problem: 'Could not parse section header or class title.',
      });
      continue;
    }

    const sectionName = formatSectionSheetName(sheetName, detected, true);
    results.push({
      sheet: sectionName,
      gradeNumber: detected.gradeNumber,
      classLabel: detected.classLabel,
      rows: extractRowsFromRange(
        sectionName,
        aoa,
        headerIndex + 1,
        endIdx,
        detected,
      ),
    });
  }
  return results;
}

function extractRowsFromRange(
  sheetName: string,
  aoa: unknown[][],
  fromIndex: number,
  toIndex: number,
  detected: { gradeNumber: number; classLabel: string },
): RosterImportRow[] {
  const rows: RosterImportRow[] = [];
  for (let index = fromIndex; index < toIndex; index += 1) {
    const cells = aoa[index] ?? [];
    const khmerLast = clean(cells[2]);
    const khmerFirst = clean(cells[3]);
    if (!khmerLast && !khmerFirst) continue;
    if (!/^\d+$/.test(westernDigits(clean(cells[0])))) continue;

    const latinLast = clean(cells[4]);
    const latinFirst = clean(cells[5]);
    const gender = parseGender(cells[6]);
    const dateOfBirth = parseDob(cells[7], cells[8], cells[9]);
    const errors: string[] = [];
    if (!khmerFirst && !khmerLast) errors.push('Missing Khmer name');
    if (!gender) errors.push(`Unknown sex "${clean(cells[6])}" (expected ប or ស)`);
    if (!dateOfBirth) {
      errors.push(
        `Invalid date of birth "${clean(cells[7])} ${clean(cells[8])} ${clean(cells[9])}"`,
      );
    }

    rows.push({
      sheet: sheetName,
      line: index + 1,
      gradeNumber: detected.gradeNumber,
      classLabel: detected.classLabel,
      studentCode: clean(cells[1]),
      khmerName: [khmerLast, khmerFirst].filter(Boolean).join(' '),
      englishName: [latinLast, latinFirst].filter(Boolean).join(' '),
      gender: gender ?? 'MALE',
      dateOfBirth: dateOfBirth ?? '',
      notes: clean(cells[10]),
      errors,
      warnings: [],
    });
  }
  return rows;
}

export function parseRosterWorkbook(workbook: XLSX.WorkBook): RosterImportSheet[] {
  const sheets: RosterImportSheet[] = [];
  for (const sheetName of workbook.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName]!, {
      header: 1,
      defval: '',
      blankrows: true,
    });
    sheets.push(...parseSheetAoa(sheetName, aoa));
  }
  return sheets;
}

export function parseRosterCsvText(text: string, sourceName = 'CSV'): RosterImportSheet[] {
  const wb = XLSX.read(text, { type: 'string' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[firstSheet]!, {
    header: 1,
    defval: '',
    blankrows: true,
  });
  return parseSheetAoa(sourceName, aoa);
}

function normalizeName(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase();
}

/** Checks parsed rows against the existing students and against each other. */
export function planRosterImport(
  sheets: RosterImportSheet[],
  existing: Pick<Student, 'studentCode' | 'khmerName' | 'dateOfBirth' | 'deleted'>[],
): RosterImportPlan {
  const people = existing.filter((s) => !s.deleted);
  const codes = new Map(people.map((s) => [s.studentCode.trim().toLowerCase(), s.khmerName]));
  const identities = new Set(people.map((s) => `${normalizeName(s.khmerName)}|${s.dateOfBirth}`));
  const ready: RosterImportRow[] = [];
  const rejected: RosterImportRow[] = [];

  for (const sheet of sheets) {
    for (const row of sheet.rows) {
      if (row.errors.length === 0) {
        const code = row.studentCode.toLowerCase();
        const identity = `${normalizeName(row.khmerName)}|${row.dateOfBirth}`;
        if (identities.has(identity)) {
          row.errors.push('Same name and date of birth already exists');
        } else {
          identities.add(identity);
          if (code && codes.has(code)) {
            row.warnings.push(
              `ID ${row.studentCode} is already used by ${codes.get(code)} — a new ID is generated`,
            );
            row.notes = [row.notes, `ID in file: ${row.studentCode}`].filter(Boolean).join(' · ');
            row.studentCode = '';
          } else if (code) {
            codes.set(code, row.khmerName);
          }
        }
      }
      (row.errors.length === 0 ? ready : rejected).push(row);
    }
  }
  return { sheets, ready, rejected };
}

export interface RosterImportResult {
  created: number;
  classesCreated: number;
  failed: { row: RosterImportRow; message: string }[];
}

export async function runRosterImport(
  db: SchoolDatabase,
  plan: RosterImportPlan,
  options: {
    academicYearId: string;
    enrollmentDate: string;
    codePrefix: string;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<RosterImportResult> {
  const result: RosterImportResult = { created: 0, classesCreated: 0, failed: [] };
  const classByKey = new Map<string, string>();
  const findClass = (grade: number, label: string) => {
    const latin = label.toUpperCase();
    const khmer = latinLetterToKhmer(latin);
    return db
      .list('classes')
      .find(
        (item) =>
          !item.deleted &&
          item.academicYearId === options.academicYearId &&
          item.gradeNumber === grade &&
          (item.label.toUpperCase() === latin || item.label === khmer),
      );
  };

  const ensureClass = async (gradeNumber: number, classLabel: string): Promise<string> => {
    const key = `${gradeNumber}|${classLabel}`;
    const cached = classByKey.get(key);
    if (cached) return cached;
    const found = findClass(gradeNumber, classLabel);
    if (found) {
      classByKey.set(key, found.id);
      return found.id;
    }
    const created = await db.repos.classes.create({
      gradeNumber,
      attendanceSessionId: null,
      label: classLabel,
      academicYearId: options.academicYearId,
      room: '',
      capacity: 45,
      homeroomTeacherId: null,
      status: 'ACTIVE',
      notes: '',
    });
    result.classesCreated += 1;
    classByKey.set(key, created.id);
    return created.id;
  };

  // Ensure classes for all valid sheets (including empty class templates like 12B, 11B)
  for (const sheet of plan.sheets) {
    if (sheet.gradeNumber != null && sheet.classLabel) {
      await ensureClass(sheet.gradeNumber, sheet.classLabel);
    }
  }

  const usedCodes = new Set(db.list('students').map((s) => s.studentCode.toLowerCase()));
  let sequence = db.list('students').length;
  const generateCode = () => {
    let candidate = '';
    do {
      sequence += 1;
      candidate = `${options.codePrefix}-${new Date().getFullYear()}-${String(sequence).padStart(4, '0')}`;
    } while (usedCodes.has(candidate.toLowerCase()));
    return candidate;
  };

  let done = 0;
  const CHUNK_SIZE = 100;
  for (let i = 0; i < plan.ready.length; i += CHUNK_SIZE) {
    const chunk = plan.ready.slice(i, i + CHUNK_SIZE);
    const studentInputs: { input: CreateInput<'students'>; id: string }[] = [];
    const enrollmentInputs: { input: CreateInput<'studentEnrollments'>; id: string }[] = [];
    const chunkRows: RosterImportRow[] = [];

    for (const row of chunk) {
      try {
        const classId = await ensureClass(row.gradeNumber, row.classLabel);
        const code = row.studentCode || generateCode();
        usedCodes.add(code.toLowerCase());
        const studentId = uuid();

        studentInputs.push({
          id: studentId,
          input: {
            studentCode: code,
            khmerName: row.khmerName,
            englishName: row.englishName,
            gender: row.gender,
            dateOfBirth: row.dateOfBirth,
            placeOfBirth: '',
            nationality: 'Khmer',
            phoneNumber: '',
            telegram: '',
            address: emptyAddress(),
            photoFileId: null,
            enrollmentDate: options.enrollmentDate,
            status: 'ACTIVE',
            notes: row.notes,
            documentFileIds: [],
            emergencyContacts: [],
          },
        });

        enrollmentInputs.push({
          id: uuid(),
          input: {
            studentId,
            academicYearId: options.academicYearId,
            gradeNumber: row.gradeNumber,
            classId,
            status: 'ACTIVE',
            enrolledAt: options.enrollmentDate,
            endedAt: null,
            outcome: null,
            notes: '',
          },
        });

        chunkRows.push(row);
      } catch (cause) {
        result.failed.push({
          row,
          message: cause instanceof Error ? cause.message : String(cause),
        });
      }
    }

    try {
      if (studentInputs.length > 0) {
        await db.repos.students.createMany(studentInputs);
        await db.repos.studentEnrollments.createMany(enrollmentInputs);
        result.created += studentInputs.length;
      }
    } catch (batchError) {
      // Fallback: if batch encounters an error, process remaining individually to isolate failures
      for (let j = 0; j < studentInputs.length; j += 1) {
        try {
          await db.repos.students.create(studentInputs[j]!.input, { id: studentInputs[j]!.id });
          await db.repos.studentEnrollments.create(enrollmentInputs[j]!.input, {
            id: enrollmentInputs[j]!.id,
          });
          result.created += 1;
        } catch (singleCause) {
          result.failed.push({
            row: chunkRows[j]!,
            message: singleCause instanceof Error ? singleCause.message : String(singleCause),
          });
        }
      }
    }

    done += chunk.length;
    options.onProgress?.(done, plan.ready.length);
  }
  return result;
}
