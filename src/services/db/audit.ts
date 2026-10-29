import type { CollectionName } from '@/types/domain';

/**
 * Audit summaries intentionally contain *identifying* information only
 * (names/codes), never medical notes, phone numbers or full addresses.
 */
export function describeEntity(collection: CollectionName, record: unknown): string {
  const value = record as Record<string, unknown> & { id?: string };
  const text = (key: string): string => {
    const raw = value[key];
    return typeof raw === 'string' ? raw : '';
  };
  const label = text('khmerName') || text('nameEn') || text('titleEn') || text('label');
  const code = text('studentCode') || text('teacherCode') || text('staffCode') || text('code');
  const identifier = code || value.id?.slice(0, 8) || '';
  switch (collection) {
    case 'students':
      return `Student ${text('studentCode')} · ${text('khmerName')}`;
    case 'guardians':
      return `Guardian ${text('khmerName')}`;
    case 'teachers':
      return `Teacher ${text('teacherCode')} · ${text('khmerName')}`;
    case 'staff':
      return `Staff ${text('staffCode')} · ${text('khmerName')}`;
    case 'classes':
      return `Class ${String(value.gradeNumber ?? '')}${text('label')}`;
    case 'subjects':
      return `Subject ${text('nameEn')}`;
    case 'attendance':
      return `Attendance ${text('date')} · ${text('status')}`;
    case 'sickReports':
      return `Sick report ${text('startDate')} – ${text('endDate')}`;
    case 'leaveRequests':
      return `Leave request ${text('startDate')} – ${text('endDate')}`;
    case 'calendarEvents':
      return `${text('type')} · ${text('titleEn')}`;
    case 'academicYears':
      return `Academic year ${text('label')}`;
    case 'users':
      return `User ${text('email')}`;
    case 'files':
      return `File ${text('fileName')}`;
    case 'school':
      return 'School profile';
    case 'settings':
      return 'Application settings';
    case 'promotionDecisions':
      return `Promotion decision · ${text('outcome')}`;
    case 'yearEndRuns':
      return `Year-end run · ${text('status')}`;
    default:
      return label ? `${collection} · ${label} ${identifier}` : `${collection} ${identifier}`;
  }
}

export const AUDIT_ACTIONS = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'RESTORE',
  'LOGIN',
  'LOGOUT',
  'UNLOCK',
  'EXPORT',
  'SYNC_PUSH',
  'SYNC_PULL',
  'CONFLICT_RESOLVE',
  'PERMISSION_CHANGE',
  'YEAR_END_APPLY',
  'BACKUP',
  'RESTORE_BACKUP',
  'SETTINGS_UPDATE',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
