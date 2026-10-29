import i18n from '@/i18n';
export function gradeLabel(
  value: number | string | null | undefined,
  language = i18n.language,
): string {
  const km = language.startsWith('km');
  if (value === '' || value == null) return km ? 'កម្រិតថ្នាក់' : 'Grade';
  const grade = Number(value);
  if (!Number.isFinite(grade)) return String(value);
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
  return value.gradeNumber === 0
    ? `${gradeLabel(0, language)} · ${value.label}`
    : `${value.gradeNumber}${value.label}`;
}
