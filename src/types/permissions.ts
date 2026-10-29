import type { Role } from './domain';

/**
 * Granular permission catalogue (spec §6.20).
 *
 * These permissions are enforced in the application layer on every mutation
 * and in navigation. They are NOT a server-enforced boundary: a Google account
 * with direct edit access to the Drive folder can bypass them. See
 * docs/SECURITY.md for the documented limitation and mitigation options.
 */
export const PERMISSIONS = [
  'NOTIFICATION_VIEW',
  'NOTIFICATION_SEND',
  'STUDENT_VIEW',
  'STUDENT_CREATE',
  'STUDENT_UPDATE',
  'STUDENT_ARCHIVE',
  'STUDENT_DELETE',
  'STUDENT_IMPORT',
  'STUDENT_EXPORT',

  'GUARDIAN_VIEW',
  'GUARDIAN_CREATE',
  'GUARDIAN_UPDATE',
  'GUARDIAN_DELETE',

  'TEACHER_VIEW',
  'TEACHER_CREATE',
  'TEACHER_UPDATE',
  'TEACHER_DELETE',

  'STAFF_VIEW',
  'STAFF_CREATE',
  'STAFF_UPDATE',
  'STAFF_DELETE',

  'CLASS_VIEW',
  'CLASS_CREATE',
  'CLASS_UPDATE',
  'CLASS_DELETE',

  'GRADE_VIEW',
  'GRADE_MANAGE',

  'SUBJECT_VIEW',
  'SUBJECT_CREATE',
  'SUBJECT_UPDATE',
  'SUBJECT_DELETE',

  'ASSIGNMENT_VIEW',
  'ASSIGNMENT_MANAGE',

  'SCHEDULE_VIEW',
  'SCHEDULE_CREATE',
  'SCHEDULE_UPDATE',
  'SCHEDULE_DELETE',

  'ATTENDANCE_VIEW',
  'ATTENDANCE_CREATE',
  'ATTENDANCE_UPDATE',
  'ATTENDANCE_EXPORT',

  'SICK_REPORT_VIEW',
  'SICK_REPORT_CREATE',
  'SICK_REPORT_UPDATE',
  'SICK_REPORT_APPROVE',

  'LEAVE_REQUEST_VIEW',
  'LEAVE_REQUEST_CREATE',
  'LEAVE_REQUEST_APPROVE',

  'CALENDAR_VIEW',
  'CALENDAR_MANAGE',

  'ACADEMIC_YEAR_VIEW',
  'ACADEMIC_YEAR_MANAGE',
  'ACADEMIC_YEAR_CLOSE',

  'REPORT_VIEW',
  'REPORT_EXPORT',

  'FILE_VIEW',
  'FILE_UPLOAD',
  'FILE_DELETE',
  'FILE_RESTRICTED_VIEW',

  'USER_VIEW',
  'USER_MANAGE',
  'PERMISSION_MANAGE',
  'SYNC_VIEW',
  'SYNC_MANAGE',
  'BACKUP_MANAGE',
  'AUDIT_VIEW',
  'SETTINGS_MANAGE',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export interface PermissionGroup {
  id: string;
  labelKey: string;
  permissions: Permission[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'students',
    labelKey: 'permissions.groups.students',
    permissions: [
      'STUDENT_VIEW',
      'STUDENT_CREATE',
      'STUDENT_UPDATE',
      'STUDENT_ARCHIVE',
      'STUDENT_DELETE',
      'STUDENT_IMPORT',
      'STUDENT_EXPORT',
    ],
  },
  {
    id: 'guardians',
    labelKey: 'permissions.groups.guardians',
    permissions: ['GUARDIAN_VIEW', 'GUARDIAN_CREATE', 'GUARDIAN_UPDATE', 'GUARDIAN_DELETE'],
  },
  {
    id: 'teachers',
    labelKey: 'permissions.groups.teachers',
    permissions: ['TEACHER_VIEW', 'TEACHER_CREATE', 'TEACHER_UPDATE', 'TEACHER_DELETE'],
  },
  {
    id: 'staff',
    labelKey: 'permissions.groups.staff',
    permissions: ['STAFF_VIEW', 'STAFF_CREATE', 'STAFF_UPDATE', 'STAFF_DELETE'],
  },
  {
    id: 'academics',
    labelKey: 'permissions.groups.academics',
    permissions: [
      'GRADE_VIEW',
      'GRADE_MANAGE',
      'CLASS_VIEW',
      'CLASS_CREATE',
      'CLASS_UPDATE',
      'CLASS_DELETE',
      'SUBJECT_VIEW',
      'SUBJECT_CREATE',
      'SUBJECT_UPDATE',
      'SUBJECT_DELETE',
      'ASSIGNMENT_VIEW',
      'ASSIGNMENT_MANAGE',
      'SCHEDULE_VIEW',
      'SCHEDULE_CREATE',
      'SCHEDULE_UPDATE',
      'SCHEDULE_DELETE',
    ],
  },
  {
    id: 'attendance',
    labelKey: 'permissions.groups.attendance',
    permissions: [
      'ATTENDANCE_VIEW',
      'ATTENDANCE_CREATE',
      'ATTENDANCE_UPDATE',
      'ATTENDANCE_EXPORT',
      'SICK_REPORT_VIEW',
      'SICK_REPORT_CREATE',
      'SICK_REPORT_UPDATE',
      'SICK_REPORT_APPROVE',
      'LEAVE_REQUEST_VIEW',
      'LEAVE_REQUEST_CREATE',
      'LEAVE_REQUEST_APPROVE',
      'CALENDAR_VIEW',
      'CALENDAR_MANAGE',
    ],
  },
  {
    id: 'years',
    labelKey: 'permissions.groups.years',
    permissions: [
      'ACADEMIC_YEAR_VIEW',
      'ACADEMIC_YEAR_MANAGE',
      'ACADEMIC_YEAR_CLOSE',
      'REPORT_VIEW',
      'REPORT_EXPORT',
    ],
  },
  {
    id: 'files',
    labelKey: 'permissions.groups.files',
    permissions: ['FILE_VIEW', 'FILE_UPLOAD', 'FILE_DELETE', 'FILE_RESTRICTED_VIEW'],
  },
  {
    id: 'system',
    labelKey: 'permissions.groups.system',
    permissions: [
      'USER_VIEW',
      'USER_MANAGE',
      'PERMISSION_MANAGE',
      'SYNC_VIEW',
      'SYNC_MANAGE',
      'BACKUP_MANAGE',
      'AUDIT_VIEW',
      'SETTINGS_MANAGE',
    ],
  },
];

/** Sensible defaults for a newly invited Staff account: read & attendance only. */
export const DEFAULT_STAFF_PERMISSIONS: Permission[] = [
  'STUDENT_VIEW',
  'GUARDIAN_VIEW',
  'TEACHER_VIEW',
  'CLASS_VIEW',
  'GRADE_VIEW',
  'GRADE_MANAGE',
  'SUBJECT_VIEW',
  'ASSIGNMENT_VIEW',
  'SCHEDULE_VIEW',
  'ATTENDANCE_VIEW',
  'ATTENDANCE_CREATE',
  'ATTENDANCE_UPDATE',
  'SICK_REPORT_VIEW',
  'SICK_REPORT_CREATE',
  'LEAVE_REQUEST_VIEW',
  'CALENDAR_VIEW',
  'ACADEMIC_YEAR_VIEW',
  'REPORT_VIEW',
  'FILE_VIEW',
];

/** Sensible defaults for a newly invited Teacher account: assigned student/class view, attendance & grades. */
export const DEFAULT_TEACHER_PERMISSIONS: Permission[] = [
  'STUDENT_VIEW',
  'CLASS_VIEW',
  'GRADE_VIEW',
  'GRADE_MANAGE',
  'SUBJECT_VIEW',
  'ASSIGNMENT_VIEW',
  'SCHEDULE_VIEW',
  'ATTENDANCE_VIEW',
  'ATTENDANCE_CREATE',
  'ATTENDANCE_UPDATE',
  'CALENDAR_VIEW',
  'REPORT_VIEW',
];

/** Implied permissions: granting the key implies the values. */
export const PERMISSION_IMPLICATIONS: Partial<Record<Permission, Permission[]>> = {
  STUDENT_CREATE: ['STUDENT_VIEW'],
  STUDENT_UPDATE: ['STUDENT_VIEW'],
  STUDENT_ARCHIVE: ['STUDENT_VIEW'],
  STUDENT_DELETE: ['STUDENT_VIEW', 'STUDENT_ARCHIVE'],
  STUDENT_IMPORT: ['STUDENT_VIEW', 'STUDENT_CREATE'],
  STUDENT_EXPORT: ['STUDENT_VIEW'],
  GUARDIAN_CREATE: ['GUARDIAN_VIEW', 'STUDENT_VIEW'],
  GUARDIAN_UPDATE: ['GUARDIAN_VIEW'],
  GUARDIAN_DELETE: ['GUARDIAN_VIEW'],
  TEACHER_CREATE: ['TEACHER_VIEW'],
  TEACHER_UPDATE: ['TEACHER_VIEW'],
  TEACHER_DELETE: ['TEACHER_VIEW'],
  STAFF_CREATE: ['STAFF_VIEW'],
  STAFF_UPDATE: ['STAFF_VIEW'],
  STAFF_DELETE: ['STAFF_VIEW'],
  // Class screens need the academic-year label and dates as read-only context.
  CLASS_VIEW: ['ACADEMIC_YEAR_VIEW'],
  CLASS_CREATE: ['CLASS_VIEW', 'GRADE_VIEW'],
  CLASS_UPDATE: ['CLASS_VIEW'],
  CLASS_DELETE: ['CLASS_VIEW'],
  GRADE_MANAGE: ['GRADE_VIEW'],
  SUBJECT_CREATE: ['SUBJECT_VIEW'],
  SUBJECT_UPDATE: ['SUBJECT_VIEW'],
  SUBJECT_DELETE: ['SUBJECT_VIEW'],
  ASSIGNMENT_MANAGE: ['ASSIGNMENT_VIEW', 'TEACHER_VIEW', 'CLASS_VIEW', 'SUBJECT_VIEW'],
  SCHEDULE_CREATE: ['SCHEDULE_VIEW', 'CLASS_VIEW', 'SUBJECT_VIEW'],
  SCHEDULE_UPDATE: ['SCHEDULE_VIEW'],
  SCHEDULE_DELETE: ['SCHEDULE_VIEW'],
  ATTENDANCE_CREATE: ['ATTENDANCE_VIEW', 'STUDENT_VIEW'],
  ATTENDANCE_UPDATE: ['ATTENDANCE_VIEW'],
  ATTENDANCE_EXPORT: ['ATTENDANCE_VIEW'],
  SICK_REPORT_CREATE: ['SICK_REPORT_VIEW', 'STUDENT_VIEW'],
  SICK_REPORT_UPDATE: ['SICK_REPORT_VIEW'],
  SICK_REPORT_APPROVE: ['SICK_REPORT_VIEW'],
  LEAVE_REQUEST_CREATE: ['LEAVE_REQUEST_VIEW', 'STUDENT_VIEW'],
  LEAVE_REQUEST_APPROVE: ['LEAVE_REQUEST_VIEW'],
  CALENDAR_MANAGE: ['CALENDAR_VIEW'],
  ACADEMIC_YEAR_MANAGE: ['ACADEMIC_YEAR_VIEW'],
  ACADEMIC_YEAR_CLOSE: ['ACADEMIC_YEAR_VIEW', 'ACADEMIC_YEAR_MANAGE'],
  REPORT_EXPORT: ['REPORT_VIEW'],
  FILE_UPLOAD: ['FILE_VIEW'],
  FILE_DELETE: ['FILE_VIEW'],
  FILE_RESTRICTED_VIEW: ['FILE_VIEW'],
  USER_MANAGE: ['USER_VIEW'],
  PERMISSION_MANAGE: ['USER_VIEW'],
  SYNC_MANAGE: ['SYNC_VIEW'],
  BACKUP_MANAGE: ['SYNC_VIEW', 'SETTINGS_MANAGE'],
  AUDIT_VIEW: [],
  SETTINGS_MANAGE: [],
};

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

/** Expands implied permissions, preserving order of the catalogue. */
export function expandPermissions(granted: readonly string[]): Set<Permission> {
  const result = new Set<Permission>();
  const queue = granted.filter(isPermission);
  while (queue.length > 0) {
    const permission = queue.pop();
    if (!permission || result.has(permission)) continue;
    result.add(permission);
    for (const implied of PERMISSION_IMPLICATIONS[permission] ?? []) queue.push(implied);
  }
  return result;
}

export function permissionsForRole(role: Role, grants: readonly string[] = []): Set<Permission> {
  if (role === 'ADMIN') return new Set(PERMISSIONS);
  const notificationAccess: Permission[] = ['NOTIFICATION_VIEW', 'NOTIFICATION_SEND'];
  if (grants.length === 0) {
    if (role === 'TEACHER')
      return expandPermissions([...DEFAULT_TEACHER_PERMISSIONS, ...notificationAccess]);
    if (role === 'STAFF')
      return expandPermissions([...DEFAULT_STAFF_PERMISSIONS, ...notificationAccess]);
  }
  return expandPermissions([...grants, ...notificationAccess]);
}

export interface NavPermissionRequirement {
  anyOf?: Permission[];
  allOf?: Permission[];
}

export function hasPermission(
  effective: ReadonlySet<Permission>,
  permission: Permission | undefined,
): boolean {
  if (!permission) return true;
  return effective.has(permission);
}

export function hasAnyPermission(
  effective: ReadonlySet<Permission>,
  required: readonly Permission[] | undefined,
): boolean {
  if (!required || required.length === 0) return true;
  return required.some((permission) => effective.has(permission));
}
