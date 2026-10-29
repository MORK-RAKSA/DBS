import { uuid } from '@/lib/id';
import type { CreateInput } from '@/services/db/repository';

/** Starter curriculum. Editable suggestions, not a fixed national curriculum. */
export const STARTER_SUBJECTS: {
  code: string;
  nameKm: string;
  nameEn: string;
  grades: number[];
}[] = [
  { code: 'KHM', nameKm: 'ភាសាខ្មែរ', nameEn: 'Khmer Language', grades: range(1, 12) },
  { code: 'MATH', nameKm: 'គណិតវិទ្យា', nameEn: 'Mathematics', grades: range(1, 12) },
  { code: 'ENG', nameKm: 'ភាសាអង់គ្លេស', nameEn: 'English', grades: range(1, 12) },
  { code: 'SCI', nameKm: 'វិទ្យាសាស្ត្រ', nameEn: 'Science', grades: range(1, 9) },
  { code: 'PHY', nameKm: 'រូបវិទ្យា', nameEn: 'Physics', grades: range(7, 12) },
  { code: 'CHEM', nameKm: 'គីមីវិទ្យា', nameEn: 'Chemistry', grades: range(7, 12) },
  { code: 'BIO', nameKm: 'ជីវវិទ្យា', nameEn: 'Biology', grades: range(7, 12) },
  { code: 'HIST', nameKm: 'ប្រវត្តិវិទ្យា', nameEn: 'History', grades: range(4, 12) },
  { code: 'GEO', nameKm: 'ភូមិវិទ្យា', nameEn: 'Geography', grades: range(4, 12) },
  { code: 'CIV', nameKm: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', nameEn: 'Moral & Civics', grades: range(1, 12) },
  { code: 'ICT', nameKm: 'កុំព្យូទ័រ', nameEn: 'Computer Science', grades: range(4, 12) },
  { code: 'PE', nameKm: 'កីឡា', nameEn: 'Physical Education', grades: range(1, 12) },
  { code: 'ART', nameKm: 'សិល្បៈ', nameEn: 'Art', grades: range(1, 9) },
];

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

export function buildStarterSubjects(): CreateInput<'subjects'>[] {
  return STARTER_SUBJECTS.map((subject) => ({
    code: subject.code,
    nameKm: subject.nameKm,
    nameEn: subject.nameEn,
    description: '',
    gradeNumbers: subject.grades,
    active: true,
  }));
}

/** Default lesson periods (7 lessons + a break), editable in Settings. */
export function buildDefaultPeriods() {
  const lessons = [
    ['ម៉ោងទី១', 'Period 1', '07:00', '07:50'],
    ['ម៉ោងទី២', 'Period 2', '07:50', '08:40'],
    ['ម៉ោងទី៣', 'Period 3', '08:40', '09:30'],
    ['សម្រាក', 'Break', '09:30', '09:50'],
    ['ម៉ោងទី៤', 'Period 4', '09:50', '10:40'],
    ['ម៉ោងទី៥', 'Period 5', '10:40', '11:30'],
    ['ម៉ោងទី៦', 'Period 6', '13:00', '13:50'],
    ['ម៉ោងទី៧', 'Period 7', '13:50', '14:40'],
    ['ម៉ោងទី៨', 'Period 8', '14:40', '15:30'],
  ] as const;
  return lessons.map(([labelKm, labelEn, startTime, endTime], index) => ({
    id: uuid(),
    labelKm,
    labelEn,
    startTime,
    endTime,
    isBreak: index === 3,
  }));
}

const KHMER_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];

/** Grade display names in both languages (1–12). */
export const GRADE_LABELS: Record<number, { km: string; en: string }> = Object.fromEntries(
  Array.from({ length: 12 }, (_, index) => {
    const grade = index + 1;
    return [grade, { km: `ថ្នាក់ទី${khmerNumber(grade)}`, en: `Grade ${grade}` }];
  }),
);

export function khmerNumber(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => KHMER_DIGITS[Number(digit)] ?? digit);
}
