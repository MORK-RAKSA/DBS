export const GRADES = [-3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/**
 * Cambodian school levels:
 *  - Kindergarten: grades -3 (KG1), -2 (KG2), -1 (KG3) [also 0 for legacy]
 *  - Primary school: grades 1–6
 *  - Secondary school: grades 7–9
 *  - High school: grades 10–12
 */
export type SchoolLevel = 'KINDERGARTEN' | 'PRIMARY' | 'SECONDARY' | 'HIGH';

export const SCHOOL_LEVELS: SchoolLevel[] = ['KINDERGARTEN', 'PRIMARY', 'SECONDARY', 'HIGH'];

export const SCHOOL_LEVEL_GRADES: Record<SchoolLevel, number[]> = {
  KINDERGARTEN: [-3, -2, -1, 0],
  PRIMARY: [1, 2, 3, 4, 5, 6],
  SECONDARY: [7, 8, 9],
  HIGH: [10, 11, 12],
};

export function schoolLevelForGrade(gradeNumber: number): SchoolLevel {
  if (gradeNumber <= 0) return 'KINDERGARTEN';
  if (gradeNumber <= 6) return 'PRIMARY';
  if (gradeNumber <= 9) return 'SECONDARY';
  return 'HIGH';
}

export function schoolLevelLabelKey(level: SchoolLevel): string {
  return `schoolLevels.${level}`;
}

export const KHMER_CLASS_LETTERS = [
  'ក', 'ខ', 'គ', 'ឃ', 'ង',
  'ច', 'ឆ', 'ជ', 'ឈ', 'ញ',
  'ដ', 'ឋ', 'ឌ', 'ឍ', 'ណ',
  'ត', 'ថ', 'ទ', 'ធ', 'ន',
  'ប', 'ផ', 'ព', 'ភ', 'ម',
  'យ', 'រ', 'ល', 'វ', 'ស',
  'ហ', 'ឡ', 'អ',
] as const;

export const LATIN_CLASS_LETTERS = Array.from({ length: 26 }, (_, index) =>
  String.fromCharCode(65 + index),
);

export const CLASS_LETTERS = [...KHMER_CLASS_LETTERS, ...LATIN_CLASS_LETTERS];

export const RELATIONSHIP_OPTIONS = [
  'FATHER',
  'MOTHER',
  'GRANDFATHER',
  'GRANDMOTHER',
  'UNCLE',
  'AUNT',
  'SIBLING',
  'GUARDIAN',
  'OTHER',
] as const;

export const ATTENDANCE_STATUS_LIST = [
  'PRESENT',
  'ABSENT',
  'SICK',
  'LATE',
  'EXCUSED_LEAVE',
] as const;

export const ATTENDANCE_COLORS: Record<string, string> = {
  PRESENT: 'bg-success/15 text-success border-success/30',
  ABSENT: 'bg-destructive/12 text-destructive border-destructive/30',
  SICK: 'bg-warning/20 text-warning-foreground border-warning/40 dark:text-warning',
  LATE: 'bg-info/12 text-info border-info/30',
  EXCUSED_LEAVE: 'bg-secondary text-secondary-foreground border-border',
};

export const FILE_SIZE_LIMIT = 25 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ALLOWED_DOCUMENT_TYPES = [...ALLOWED_IMAGE_TYPES, 'application/pdf'];
