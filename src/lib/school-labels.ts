import i18n from '@/i18n';

export function gradeLabel(
  value: number | string | null | undefined,
  language = i18n.language,
): string {
  const km = language.startsWith('km');
  if (value === '' || value == null) return km ? 'កម្រិតថ្នាក់' : 'Grade';
  const grade = Number(value);
  if (!Number.isFinite(grade)) return String(value);
  if (grade === -3) return km ? 'មត្តេយ្យកម្រិតទាប (KG1)' : 'Kindergarten 1';
  if (grade === -2) return km ? 'មត្តេយ្យកម្រិតមធ្យម (KG2)' : 'Kindergarten 2';
  if (grade === -1) return km ? 'មត្តេយ្យកម្រិតខ្ពស់ (KG3)' : 'Kindergarten 3';
  if (grade === 0) return km ? 'ថ្នាក់មត្តេយ្យ' : 'Kindergarten';
  const digits = km
    ? String(grade).replace(/\d/g, (digit) => '០១២៣៤៥៦៧៨៩'[Number(digit)]!)
    : String(grade);
  return km ? `ថ្នាក់ទី${digits}` : `Grade ${digits}`;
}

export function classLabel(
  value: { gradeNumber: number; label: string },
  language = i18n.language,
): string {
  const km = language.startsWith('km');
  if (value.gradeNumber === -3) return km ? `មត្តេយ្យទាប · ${value.label}` : `KG1 ${value.label}`;
  if (value.gradeNumber === -2) return km ? `មត្តេយ្យមធ្យម · ${value.label}` : `KG2 ${value.label}`;
  if (value.gradeNumber === -1) return km ? `មត្តេយ្យខ្ពស់ · ${value.label}` : `KG3 ${value.label}`;
  return value.gradeNumber === 0
    ? `${gradeLabel(0, language)} · ${value.label}`
    : `${value.gradeNumber}${value.label}`;
}
