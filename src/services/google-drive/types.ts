import type { CollectionName } from '@/types/domain';

/**
 * Minimal Google Drive port used by the sync engine.
 *
 * Implementations:
 *  - GoogleDriveClient (real API v3, OAuth PKCE)
 *  - LocalDriveClient (simulated drive for evaluation and tests)
 */

export interface DriveFolderNode {
  key: string;
  id: string;
}

export interface DriveStructure {
  rootFolderId: string;
  /** Path key (e.g. `entities/students`) → Drive folder id. */
  folders: Record<string, string>;
  driveType: 'MY_DRIVE' | 'SHARED_DRIVE';
}

export interface DriveFileMeta {
  id: string;
  name: string;
  parentId: string;
  modifiedTime: string;
  version: number;
  size: number;
  md5Checksum?: string;
}

export interface DriveUploadResult {
  id: string;
  modifiedTime: string;
  version: number;
  etag?: string;
}

export interface DriveFileContent {
  meta: DriveFileMeta;
  content: string;
}

export interface DrivePort {
  readonly kind: 'google' | 'local';
  ensureStructure(): Promise<DriveStructure>;
  listFiles(folderKey: string, modifiedSince?: string | null): Promise<DriveFileMeta[]>;
  download(fileId: string): Promise<DriveFileContent | null>;
  upload(options: {
    folderKey: string;
    fileName: string;
    content: string;
    existingFileId?: string | null;
  }): Promise<DriveUploadResult>;
  uploadBinary(options: {
    folderKey: string;
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
  }): Promise<DriveUploadResult>;
  update(fileId: string, content: string, etag?: string): Promise<DriveUploadResult>;
  remove(fileId: string): Promise<void>;
  ensureFolder(key: string): Promise<string>;
  quota?(): Promise<{ used: number; limit: number } | null>;
}

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
    readonly retryAfterMs?: number,
    readonly reason?: string,
  ) {
    super(message);
    this.name = 'DriveError';
  }
}

export interface DriveFileSpec {
  collection: CollectionName | string;
  id: string;
}

export const DRIVE_ENTITY_FOLDERS: Record<string, string> = {
  students: 'students',
  studentEnrollments: 'students',
  guardians: 'parents',
  studentGuardians: 'parents',
  teachers: 'teachers',
  staff: 'staff',
  classes: 'classes',
  subjects: 'subjects',
  teachingAssignments: 'teacher-assignments',
  homeroomAssignments: 'homeroom-assignments',
  academicYears: 'academic-years',
  scheduleEntries: 'schedules',
  attendance: 'attendance',
  examinationScores: 'grades',
  sickReports: 'sick-reports',
  leaveRequests: 'leave-requests',
  calendarEvents: 'school-calendar',
  promotionDecisions: 'promotion-history',
  yearEndRuns: 'promotion-history',
  users: 'users',
  files: 'attachments',
  auditEvents: 'audit-logs',
  school: 'config',
  settings: 'config',
  notifications: 'notifications',
};

/** Top-level folder layout created in Drive. */
export const DRIVE_FOLDERS = [
  'notifications',
  'entities/notifications',
  'config',
  'users',
  'permissions',
  'students',
  'parents',
  'teachers',
  'staff',
  'grades',
  'classes',
  'subjects',
  'teacher-assignments',
  'homeroom-assignments',
  'schedules',
  'academic-years',
  'school-calendar',
  'vacations',
  'attendance',
  'sick-reports',
  'leave-requests',
  'promotion-history',
  'attachments',
  'attachments/students',
  'attachments/staff',
  'attachments/restricted-reports',
  'sync',
  'sync/events',
  'sync/checkpoints',
  'sync/conflicts',
  'audit-logs',
  'backups',
  'entities',
  'entities/students',
  'entities/studentEnrollments',
  'entities/guardians',
  'entities/studentGuardians',
  'entities/teachers',
  'entities/staff',
  'entities/classes',
  'entities/subjects',
  'entities/teachingAssignments',
  'entities/homeroomAssignments',
  'entities/academicYears',
  'entities/scheduleEntries',
  'entities/attendance',
  'entities/sickReports',
  'entities/leaveRequests',
  'entities/calendarEvents',
  'entities/promotionDecisions',
  'entities/yearEndRuns',
  'entities/users',
  'entities/files',
  'entities/auditEvents',
  'entities/school',
  'entities/settings',
] as const;

export function entityFolderKey(collection: string): string {
  return `entities/${collection}`;
}

export function entityFolderFor(collection: string): string {
  return DRIVE_ENTITY_FOLDERS[collection] ?? 'config';
}
