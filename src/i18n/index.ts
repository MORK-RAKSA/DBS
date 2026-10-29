import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { z } from 'zod';
import en from './en.json';
import km from './km.json';
import type { LanguageCode } from '@/types/domain';

export const resources = {
  en: { translation: en },
  km: { translation: km },
} as const;

void i18n.use(initReactI18next).init({
  resources,
  lng: 'km',
  fallbackLng: 'en',
  supportedLngs: ['km', 'en'],
  interpolation: { escapeValue: false },
  returnNull: false,
  react: { useSuspense: false },
});

/**
 * Khmer translations for the custom validation messages used across schemas.
 * Type errors are localized through the Zod error map; this table covers
 * semantic messages authored in the schema files.
 */
const CUSTOM_VALIDATION_KM: Record<string, string> = {
  'Khmer name is required': 'ត្រូវបំពេញឈ្មោះជាភាសាខ្មែរ។',
  'Reason is required': 'ត្រូវបំពេញមូលហេតុ។',
  'Class label must be a single letter A–Z': 'អក្សរថ្នាក់ត្រូវតែជាអក្សរតែមួយពី A ដល់ Z។',
  'Expected a calendar date (YYYY-MM-DD)': 'កាលបរិច្ឆេទត្រូវមានទម្រង់ YYYY-MM-DD។',
  'A reason is required for this attendance status.':
    'ត្រូវការមូលហេតុសម្រាប់ស្ថានភាពវត្តមាននេះ។',
  'Authorization details are required for excused leave.':
    'ត្រូវបំពេញព័ត៌មានអនុញ្ញាតសម្រាប់ច្បាប់អនុញ្ញាត។',
  'The end date must be on or after the start date.':
    'ថ្ងៃបញ្ចប់ត្រូវតែស្មើ ឬក្រោយថ្ងៃចាប់ផ្តើម។',
  'The academic year end date must be after the start date.':
    'ថ្ងៃបញ្ចប់ឆ្នាំសិក្សាត្រូវតែក្រោយថ្ងៃចាប់ផ្តើម។',
  'Date of birth cannot be in the future.': 'ថ្ងៃខែឆ្នាំកំណើតមិនអាចនៅអនាគតបានទេ។',
  'The passphrase must be at least 8 characters.':
    'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ។',
  'Student code is required': 'ត្រូវបំពេញលេខកូដសិស្ស។',
};

export function translateValidationMessage(message: string, language: string = i18n.language): string {
  if (language !== 'km') return message;
  return CUSTOM_VALIDATION_KM[message] ?? message;
}

function installZodErrorMap(language: string): void {
  z.setErrorMap((issue, ctx) => {
    const t = (key: string) => i18n.t(`validation.${key}`, { defaultValue: ctx.defaultError });
    switch (issue.code) {
      case z.ZodIssueCode.invalid_type:
        if (issue.received === 'undefined' || issue.received === 'null') {
          return { message: t('required') };
        }
        return { message: translateValidationMessage(ctx.defaultError, language) };
      case z.ZodIssueCode.invalid_string:
        if (issue.validation === 'email') return { message: t('invalidEmail') };
        if (issue.validation === 'regex') {
          return { message: translateValidationMessage(issue.message ?? ctx.defaultError, language) };
        }
        return { message: translateValidationMessage(ctx.defaultError, language) };
      case z.ZodIssueCode.too_small:
        if (issue.type === 'string' && issue.minimum === 1) return { message: t('required') };
        if (issue.type === 'number') return { message: t('positiveNumber') };
        return { message: t('tooShort') };
      case z.ZodIssueCode.too_big:
        return { message: t('tooLong') };
      case z.ZodIssueCode.custom:
        return { message: translateValidationMessage(issue.message ?? ctx.defaultError, language) };
      default:
        return { message: translateValidationMessage(ctx.defaultError, language) };
    }
  });
}

installZodErrorMap('km');

export async function setAppLanguage(language: LanguageCode): Promise<void> {
  await i18n.changeLanguage(language);
  installZodErrorMap(language);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language === 'km' ? 'km' : 'en';
    document.title =
      language === 'km'
        ? 'ប្រព័ន្ធគ្រប់គ្រងសាលា | School Management'
        : 'School Management System';
  }
}

export const t = i18n.t.bind(i18n);

export { i18n };
export default i18n;
