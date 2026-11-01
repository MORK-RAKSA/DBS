import { z } from 'zod';

/**
 * Domain models for the school management system.
 *
 * Every persisted record inherits {@link recordMeta}:
 *  - stable UUID identity (never reused, never derived from names)
 *  - schemaVersion for migrations
 *  - revision for optimistic concurrency / conflict detection
 *  - tombstones (deleted + deletedAt) instead of hard deletes
 *
 * Validation happens at the persistence boundary (repository) and in forms.
 */

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a calendar date (YYYY-MM-DD)');
export const isoDateTime = z.string().datetime({ offset: true });
export const uuid = z.string().uuid();

export const recordMeta = z.object({
  /** Local-only synthetic records, tracked by the preview manifest. */
  previewBatchId: z.string().optional(),
  id: uuid,
  schemaVersion: z.number().int().positive(),
  revision: z.number().int().nonnegative(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  createdBy: z.string().min(1),
  updatedBy: z.string().min(1),
  deleted: z.boolean().default(false),
  deletedAt: isoDateTime.nullable().default(null),
  lastDeviceId: z.string().min(1),
  /**
   * Revision that Google Drive has confirmed. `revision > syncedRevision`
   * means the record has unsynchronised local changes. This lets the outbox be
   * rebuilt after a crash without losing a write.
   */
  syncedRevision: z.number().int().nonnegative().default(0),
});

export const GENDERS = ['MALE', 'FEMALE', 'OTHER'] as const;
export const gender = z.enum(GENDERS);
export type Gender = z.infer<typeof gender>;

export const LANGUAGE_CODES = ['km', 'en'] as const;
export const languageCode = z.enum(LANGUAGE_CODES);
export type LanguageCode = z.infer<typeof languageCode>;

/* ------------------------------------------------------------------ roles */

export const ROLES = ['ADMIN', 'STAFF', 'TEACHER'] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const USER_STATUSES = ['ACTIVE', 'SUSPENDED', 'PENDING'] as const;
export const userStatus = z.enum(USER_STATUSES);
export type UserStatus = z.infer<typeof userStatus>;

/* --------------------------------------------------------------- address  */

export const addressSnapshot = z.object({
  provinceKm: z.string().default(''),
  provinceEn: z.string().default(''),
  districtKm: z.string().default(''),
  districtEn: z.string().default(''),
  communeKm: z.string().default(''),
  communeEn: z.string().default(''),
  villageKm: z.string().default(''),
  villageEn: z.string().default(''),
});

export const cambodiaAddress = z.object({
  provinceCode: z.string().default(''),
  districtCode: z.string().default(''),
  communeCode: z.string().default(''),
  villageCode: z.string().default(''),
  houseNumber: z.string().max(60).default(''),
  street: z.string().max(160).default(''),
  extra: z.string().max(500).default(''),
  /**
   * Historical label snapshot. Administrative boundaries change; a student's
   * recorded address must stay readable even if a village later disappears
   * from the reference dataset.
   */
  snapshot: addressSnapshot.default({}),
  datasetVersion: z.string().default(''),
});
export type CambodiaAddress = z.infer<typeof cambodiaAddress>;

/* -------------------------------------------------------------- students  */

export const STUDENT_STATUSES = [
  'ACTIVE',
  'TRANSFERRED',
  'GRADUATED',
  'WITHDRAWN',
  'ARCHIVED',
] as const;
export const studentStatus = z.enum(STUDENT_STATUSES);
export type StudentStatus = z.infer<typeof studentStatus>;

export const ENROLLMENT_STATUSES = ['ACTIVE', 'COMPLETED', 'TRANSFERRED', 'WITHDRAWN'] as const;
export const enrollmentStatus = z.enum(ENROLLMENT_STATUSES);
export type EnrollmentStatus = z.infer<typeof enrollmentStatus>;

export const student = recordMeta.extend({
  archivedBy: z.string().nullable().default(null),
  archiveApprovedAt: isoDateTime.nullable().default(null),
  studentCode: z.string().min(1).max(40),
  khmerName: z.string().min(1, 'Khmer name is required').max(160),
  englishName: z.string().max(160).default(''),
  gender: gender,
  dateOfBirth: isoDate,
  placeOfBirth: z.string().max(300).default(''),
  birthAddress: cambodiaAddress.optional(),
  nationality: z.string().max(60).default('Khmer'),
  phoneNumber: z.string().max(40).default(''),
  telegram: z.string().max(80).default(''),
  address: cambodiaAddress,
  photoFileId: z.string().nullable().default(null),
  enrollmentDate: isoDate,
  status: studentStatus.default('ACTIVE'),
  notes: z.string().max(2000).default(''),
  documentFileIds: z.array(uuid).default([]),
  emergencyContacts: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        phone: z.string().min(3).max(40),
        relationship: z.string().max(60).default(''),
      }),
    )
    .default([]),
});
export type Student = z.infer<typeof student>;

export const studentEnrollment = recordMeta.extend({
  studentId: uuid,
  academicYearId: uuid,
  gradeNumber: z.number().int().min(-3).max(12),
  classId: uuid.nullable().default(null),
  status: enrollmentStatus.default('ACTIVE'),
  enrolledAt: isoDate,
  endedAt: isoDate.nullable().default(null),
  outcome: z.string().max(40).nullable().default(null),
  notes: z.string().max(1000).default(''),
});
export type StudentEnrollment = z.infer<typeof studentEnrollment>;

/* -------------------------------------------------------------- guardians */

export const RELATIONSHIPS = [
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
export const relationship = z.enum(RELATIONSHIPS);
export type Relationship = z.infer<typeof relationship>;

export const guardian = recordMeta.extend({
  khmerName: z.string().min(1, 'Khmer name is required').max(160),
  englishName: z.string().max(160).default(''),
  gender: gender.nullable().default(null),
  phone: z.string().min(3).max(40),
  alternatePhone: z.string().max(40).default(''),
  occupation: z.string().max(120).default(''),
  /** When false the guardian shares the student's household address. */
  hasSeparateAddress: z.boolean().default(false),
  address: cambodiaAddress,
  notes: z.string().max(2000).default(''),
  photoFileId: z.string().nullable().default(null),
});
export type Guardian = z.infer<typeof guardian>;

export const studentGuardian = recordMeta.extend({
  studentId: uuid,
  guardianId: uuid,
  relationship: relationship,
  isPrimary: z.boolean().default(false),
  isEmergency: z.boolean().default(false),
  priority: z.number().int().min(1).max(10).default(1),
  notes: z.string().max(500).default(''),
});
export type StudentGuardian = z.infer<typeof studentGuardian>;

/* --------------------------------------------------------------- teachers */

export const EMPLOYMENT_STATUSES = ['ACTIVE', 'ON_LEAVE', 'RESIGNED', 'RETIRED'] as const;
export const employmentStatus = z.enum(EMPLOYMENT_STATUSES);
export type EmploymentStatus = z.infer<typeof employmentStatus>;

export const teacher = recordMeta.extend({
  teacherCode: z.string().min(1).max(40),
  khmerName: z.string().min(1, 'Khmer name is required').max(160),
  englishName: z.string().max(160).default(''),
  gender: gender,
  dateOfBirth: isoDate.nullable().default(null),
  phone: z.string().max(40).default(''),
  email: z.string().email().or(z.literal('')).default(''),
  address: cambodiaAddress,
  photoFileId: z.string().nullable().default(null),
  photoAspectRatio: z.enum(['3:4', '4:6']).default('3:4'),
  documentFileIds: z.array(uuid).default([]),
  employmentStatus: employmentStatus.default('ACTIVE'),
  joiningDate: isoDate,
  subjectIds: z.array(uuid).default([]),
  notes: z.string().max(2000).default(''),
});
export type Teacher = z.infer<typeof teacher>;

export const staffMember = recordMeta.extend({
  staffCode: z.string().min(1).max(40),
  khmerName: z.string().min(1, 'Khmer name is required').max(160),
  englishName: z.string().max(160).default(''),
  gender: gender,
  dateOfBirth: isoDate.nullable().default(null),
  phone: z.string().max(40).default(''),
  email: z.string().email().or(z.literal('')).default(''),
  address: cambodiaAddress,
  photoFileId: z.string().nullable().default(null),
  jobTitle: z.string().min(1).max(120),
  department: z.string().max(120).default(''),
  employmentStatus: employmentStatus.default('ACTIVE'),
  joiningDate: isoDate,
  responsibilities: z.array(z.string().max(200)).default([]),
  notes: z.string().max(2000).default(''),
});
export type StaffMember = z.infer<typeof staffMember>;

/* --------------------------------------------------------------- academic */

export const classAssessmentPeriod = z.object({
  id: uuid,
  kind: z.enum(['TERM', 'SEMESTER']),
  nameKm: z.string().trim().min(1).max(100),
  nameEn: z.string().trim().min(1).max(100),
  startDate: isoDate,
  endDate: isoDate,
});
export type ClassAssessmentPeriod = z.infer<typeof classAssessmentPeriod>;
export const schoolClass = recordMeta.extend({
  attendanceSessionId: z.string().nullable().default(null),
  assessmentPeriods: z.array(classAssessmentPeriod).default([]),
  label: z.string().min(1).max(10),
  gradeNumber: z.number().int().min(-3).max(12),
  academicYearId: uuid,
  room: z.string().max(60).default(''),
  capacity: z.number().int().min(1).max(200).default(45),
  homeroomTeacherId: uuid.nullable().default(null),
  status: z.enum(['ACTIVE', 'ARCHIVED']).default('ACTIVE'),
  notes: z.string().max(1000).default(''),
});
export type SchoolClass = z.infer<typeof schoolClass>;

export const subject = recordMeta.extend({
  code: z.string().min(1).max(20),
  nameKm: z.string().min(1).max(120),
  nameEn: z.string().min(1).max(120),
  description: z.string().max(1000).default(''),
  gradeNumbers: z.array(z.number().int().min(-3).max(12)).min(1),
  active: z.boolean().default(true),
});
export type Subject = z.infer<typeof subject>;

export const teachingAssignment = recordMeta.extend({
  teacherId: uuid,
  subjectId: uuid,
  classId: uuid,
  academicYearId: uuid,
  startDate: isoDate,
  endDate: isoDate.nullable().default(null),
  notes: z.string().max(500).default(''),
});
export type TeachingAssignment = z.infer<typeof teachingAssignment>;

export const homeroomAssignment = recordMeta.extend({
  teacherId: uuid,
  classId: uuid,
  academicYearId: uuid,
  startDate: isoDate,
  endDate: isoDate.nullable().default(null),
  notes: z.string().max(500).default(''),
});
export type HomeroomAssignment = z.infer<typeof homeroomAssignment>;

export const ACADEMIC_YEAR_STATUSES = ['PLANNED', 'ACTIVE', 'CLOSED'] as const;
export const academicYearStatus = z.enum(ACADEMIC_YEAR_STATUSES);
export type AcademicYearStatus = z.infer<typeof academicYearStatus>;

export const term = z.object({
  id: uuid,
  nameKm: z.string().min(1).max(120),
  nameEn: z.string().min(1).max(120),
  startDate: isoDate,
  endDate: isoDate,
});
export type Term = z.infer<typeof term>;

export const academicYear = recordMeta.extend({
  label: z.string().min(4).max(40),
  startDate: isoDate,
  endDate: isoDate,
  status: academicYearStatus.default('PLANNED'),
  terms: z.array(term).default([]),
  notes: z.string().max(1000).default(''),
});
export type AcademicYear = z.infer<typeof academicYear>;

/* --------------------------------------------------------------- schedule */

export const schedulePeriod = z.object({
  id: uuid,
  labelKm: z.string().min(1).max(60),
  labelEn: z.string().min(1).max(60),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  isBreak: z.boolean().default(false),
});
export type SchedulePeriod = z.infer<typeof schedulePeriod>;

export const scheduleEntry = recordMeta.extend({
  classId: uuid,
  academicYearId: uuid,
  dayOfWeek: z.number().int().min(1).max(7),
  periodId: uuid,
  endPeriodId: uuid.nullable().default(null),
  subjectId: uuid.nullable().default(null),
  teacherId: uuid.nullable().default(null),
  room: z.string().max(60).default(''),
  note: z.string().max(300).default(''),
});
export type ScheduleEntry = z.infer<typeof scheduleEntry>;

/* ------------------------------------------------------------- attendance */

export const ATTENDANCE_STATUSES = [
  'PRESENT',
  'ABSENT',
  'SICK',
  'LATE',
  'EXCUSED_LEAVE',
] as const;
export const attendanceStatus = z.enum(ATTENDANCE_STATUSES);
export type AttendanceStatus = z.infer<typeof attendanceStatus>;

export const attendance = recordMeta.extend({
  studentId: uuid,
  classId: uuid,
  academicYearId: uuid,
  date: isoDate,
  sessionId: z.string().min(1).max(40),
  periodId: uuid.nullable().default(null),
  status: attendanceStatus,
  reason: z.string().max(1000).default(''),
  authorizationDetails: z.string().max(1000).default(''),
  note: z.string().max(1000).default(''),
  sickReportId: uuid.nullable().default(null),
  leaveRequestId: uuid.nullable().default(null),
});
export type Attendance = z.infer<typeof attendance>;

/* ----------------------------------------------------------- sick reports */

export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export const approvalStatus = z.enum(APPROVAL_STATUSES);
export type ApprovalStatus = z.infer<typeof approvalStatus>;

export const sickReport = recordMeta.extend({
  studentId: uuid,
  startDate: isoDate,
  endDate: isoDate,
  reason: z.string().min(1, 'Reason is required').max(1000),
  guardianNotified: z.boolean().default(false),
  guardianNotifiedAt: isoDateTime.nullable().default(null),
  attachmentFileIds: z.array(uuid).default([]),
  approvalStatus: approvalStatus.default('PENDING'),
  approvedBy: z.string().nullable().default(null),
  approvedAt: isoDateTime.nullable().default(null),
  approvalNote: z.string().max(500).default(''),
  linkedAttendanceIds: z.array(uuid).default([]),
  /** Medical detail: restricted to authorised roles only. */
  restrictedNotes: z.string().max(2000).default(''),
});
export type SickReport = z.infer<typeof sickReport>;

/* ------------------------------------------------------------------ leave */

export const LEAVE_TYPES = [
  'FAMILY',
  'TRAVEL',
  'RELIGIOUS',
  'MEDICAL',
  'EMERGENCY',
  'OTHER',
] as const;
export const leaveType = z.enum(LEAVE_TYPES);
export type LeaveType = z.infer<typeof leaveType>;

export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export const leaveStatus = z.enum(LEAVE_STATUSES);
export type LeaveStatus = z.infer<typeof leaveStatus>;

export const leaveRequest = recordMeta.extend({
  studentId: uuid,
  leaveType: leaveType,
  startDate: isoDate,
  endDate: isoDate,
  reason: z.string().min(1).max(1000),
  guardianName: z.string().max(160).default(''),
  guardianPhone: z.string().max(40).default(''),
  attachmentFileIds: z.array(uuid).default([]),
  status: leaveStatus.default('PENDING'),
  history: z
    .array(
      z.object({
        at: isoDateTime,
        by: z.string(),
        action: z.string(),
        note: z.string().default(''),
      }),
    )
    .default([]),
  linkedAttendanceIds: z.array(uuid).default([]),
});
export type LeaveRequest = z.infer<typeof leaveRequest>;

/* ----------------------------------------------------------- examinations */

export const EXAMINATION_TYPES = ['MONTHLY', 'MIDTERM', 'SEMESTER_1', 'SEMESTER_2', 'FINAL'] as const;
export const examinationType = z.enum(EXAMINATION_TYPES);
export type ExaminationType = z.infer<typeof examinationType>;

export const examinationScore = recordMeta.extend({
  studentId: uuid,
  academicYearId: uuid,
  classId: uuid,
  subjectId: uuid,
  examType: examinationType.default('MONTHLY'),
  termOrMonth: z.string().max(40).default(''),
  score: z.number().min(0).max(100),
  maxScore: z.number().min(1).max(100).default(100),
  grade: z.string().max(10).default(''),
  comments: z.string().max(500).default(''),
  recordedByTeacherId: uuid.nullable().default(null),
});
export type ExaminationScore = z.infer<typeof examinationScore>;

/* --------------------------------------------------------------- calendar */

export const CALENDAR_EVENT_TYPES = [
  'PUBLIC_HOLIDAY',
  'SCHOOL_VACATION',
  'SEMESTER_BREAK',
  'SPECIAL_CLOSURE',
  'MAKEUP_DAY',
  'EXAM_PERIOD',
  'SCHOOL_EVENT',
] as const;
export const calendarEventType = z.enum(CALENDAR_EVENT_TYPES);
export type CalendarEventType = z.infer<typeof calendarEventType>;

export const calendarEvent = recordMeta.extend({
  titleKm: z.string().min(1).max(160),
  titleEn: z.string().min(1).max(160),
  startDate: isoDate,
  endDate: isoDate,
  type: calendarEventType,
  gradeNumbers: z.array(z.number().int().min(-3).max(12)).default([]),
  classIds: z.array(uuid).default([]),
  attendanceExpected: z.boolean().default(false),
  notes: z.string().max(1000).default(''),
});
export type CalendarEvent = z.infer<typeof calendarEvent>;

/* -------------------------------------------------------- academic year end */

export const PROMOTION_OUTCOMES = [
  'PROMOTED',
  'REPEATING',
  'GRADUATED',
  'TRANSFERRED',
  'WITHDRAWN',
] as const;
export const promotionOutcome = z.enum(PROMOTION_OUTCOMES);
export type PromotionOutcome = z.infer<typeof promotionOutcome>;

export const promotionDecision = recordMeta.extend({
  studentId: uuid,
  fromAcademicYearId: uuid,
  fromGrade: z.number().int().min(1).max(12),
  fromClassId: uuid.nullable().default(null),
  toAcademicYearId: uuid.nullable().default(null),
  toGrade: z.number().int().min(1).max(12).nullable().default(null),
  toClassId: uuid.nullable().default(null),
  outcome: promotionOutcome,
  note: z.string().max(500).default(''),
});
export type PromotionDecision = z.infer<typeof promotionDecision>;

export const YEAR_END_RUN_STATUSES = ['DRAFT', 'APPLIED', 'REVERTED'] as const;
export const yearEndRun = recordMeta.extend({
  academicYearId: uuid,
  nextAcademicYearId: uuid.nullable().default(null),
  status: z.enum(YEAR_END_RUN_STATUSES).default('DRAFT'),
  decisionIds: z.array(uuid).default([]),
  appliedAt: isoDateTime.nullable().default(null),
  summary: z
    .object({
      promoted: z.number().int().nonnegative(),
      repeating: z.number().int().nonnegative(),
      graduated: z.number().int().nonnegative(),
      transferred: z.number().int().nonnegative(),
      withdrawn: z.number().int().nonnegative(),
    })
    .default({ promoted: 0, repeating: 0, graduated: 0, transferred: 0, withdrawn: 0 }),
});
export type YearEndRun = z.infer<typeof yearEndRun>;

/* ------------------------------------------------------------------ users */

export const userAccount = recordMeta.extend({
  email: z.string().email(),
  username: z.string().max(60).default(''),
  passwordHash: z.string().default(''),
  passwordSalt: z.string().default(''),
  googleSub: z.string().max(200).default(''),
  displayName: z.string().min(1).max(160),
  role: roleSchema,
  permissions: z.array(z.string()).default([]),
  status: userStatus.default('PENDING'),
  lastLoginAt: isoDateTime.nullable().default(null),
  phone: z.string().max(40).default(''),
  staffMemberId: uuid.nullable().default(null),
  teacherId: uuid.nullable().default(null),
  notes: z.string().max(500).default(''),
  inviteToken: z.string().nullable().default(null),
  inviteExpiresAt: isoDateTime.nullable().default(null),
  avatarUrl: z.string().nullable().default(null),
});
export type UserAccount = z.infer<typeof userAccount>;

/* ------------------------------------------------------------------ files */

export const FILE_STATUSES = ['LOCAL', 'QUEUED', 'UPLOADING', 'UPLOADED', 'FAILED'] as const;
export const fileRecord = recordMeta.extend({
  fileName: z.string().min(1).max(200),
  mimeType: z.string().min(1).max(120),
  size: z.number().int().nonnegative(),
  sha256: z.string().min(16).max(128),
  driveFileId: z.string().nullable().default(null),
  driveFolderPath: z.string().max(500).default(''),
  localCacheKey: z.string().nullable().default(null),
  ownerType: z.string().min(1).max(40),
  ownerId: uuid,
  status: z.enum(FILE_STATUSES).default('LOCAL'),
  restricted: z.boolean().default(false),
  uploadedBy: z.string().nullable().default(null),
  uploadedAt: isoDateTime.nullable().default(null),
  failureReason: z.string().max(500).default(''),
});
export type FileRecord = z.infer<typeof fileRecord>;

/* ------------------------------------------------------------------ audit */

export const auditEvent = recordMeta.extend({
  action: z.string().min(1).max(80),
  entityType: z.string().min(1).max(40),
  entityId: z.string().max(64),
  summary: z.string().max(500),
  actorId: z.string(),
  actorEmail: z.string(),
  actorRole: roleSchema,
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).default({}),
});
export type AuditEvent = z.infer<typeof auditEvent>;

/* ------------------------------------------------------------------- sync */

export const syncOp = z.object({
  opId: uuid,
  entityType: z.string().min(1),
  entityId: uuid,
  baseRevision: z.number().int().nonnegative(),
  action: z.enum(['UPSERT', 'DELETE']),
  payload: z.string().min(2), // encrypted envelope for the local record
  createdAt: isoDateTime,
  attempts: z.number().int().nonnegative().default(0),
  lastError: z.string().max(500).default(''),
  status: z.enum(['PENDING', 'INFLIGHT', 'FAILED']).default('PENDING'),
  nextAttemptAt: isoDateTime.nullable().default(null),
});
export type SyncOp = z.infer<typeof syncOp>;

export const conflictRecord = z.object({
  id: uuid,
  entityType: z.string().min(1),
  entityId: uuid,
  localRevision: z.number().int().nonnegative(),
  remoteRevision: z.number().int().nonnegative(),
  localUpdatedAt: isoDateTime,
  remoteUpdatedAt: isoDateTime,
  fields: z.array(
    z.object({
      field: z.string(),
      localValue: z.string(),
      remoteValue: z.string(),
    }),
  ),
  localPayload: z.string(),
  remotePayload: z.string(),
  detectedAt: isoDateTime,
  resolvedAt: isoDateTime.nullable().default(null),
  resolvedBy: z.string().nullable().default(null),
  resolution: z.enum(['LOCAL', 'REMOTE', 'MERGED']).nullable().default(null),
});
export type ConflictRecord = z.infer<typeof conflictRecord>;

export const syncState = z.object({
  lastSyncAt: isoDateTime.nullable().default(null),
  lastPushAt: isoDateTime.nullable().default(null),
  lastPullAt: isoDateTime.nullable().default(null),
  drivePageToken: z.string().nullable().default(null),
  driveChangesToken: z.string().nullable().default(null),
  status: z
    .enum(['SYNCED', 'OFFLINE', 'PENDING', 'SYNCING', 'FAILED', 'CONFLICT'])
    .default('OFFLINE'),
  lastError: z.string().max(500).default(''),
  conflictCount: z.number().int().nonnegative().default(0),
  pendingCount: z.number().int().nonnegative().default(0),
  rootFolderId: z.string().nullable().default(null),
  folderIds: z.record(z.string(), z.string()).default({}),
  retryCount: z.number().int().nonnegative().default(0),
});
export type SyncState = z.infer<typeof syncState>;

/* ----------------------------------------------------------------- school */

export const attendanceSession = z.object({
  id: z.string().min(1).max(40),
  nameKm: z.string().min(1).max(60),
  nameEn: z.string().min(1).max(60),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
export type AttendanceSession = z.infer<typeof attendanceSession>;

export const schoolProfile = recordMeta.extend({
  nameKm: z.string().min(1).max(200),
  nameEn: z.string().min(1).max(200),
  principalName: z.string().max(160).default(''),
  phone: z.string().max(40).default(''),
  email: z.string().email().or(z.literal('')).default(''),
  website: z.string().max(200).default(''),
  address: cambodiaAddress,
  logoFileId: z.string().nullable().default(null),
  timezone: z.literal('Asia/Phnom_Penh').default('Asia/Phnom_Penh'),
  defaultLanguage: languageCode.default('km'),
  currentAcademicYearId: uuid.nullable().default(null),
  studentCodePrefix: z.string().min(1).max(10).default('DBT'),
  schoolDays: z.array(z.number().int().min(1).max(7)).min(1).default([1, 2, 3, 4, 5, 6]),
  attendanceSessions: z
    .array(attendanceSession)
    .min(1)
    .default([
      { id: 'morning', nameKm: 'ព្រឹក', nameEn: 'Morning', startTime: '07:00', endTime: '11:00' },
      { id: 'afternoon', nameKm: 'រសៀល', nameEn: 'Afternoon', startTime: '13:00', endTime: '17:00' },
    ]),
  periods: z.array(schedulePeriod).default([]),
  lateReasonRequired: z.boolean().default(false),
  driveFolderId: z.string().nullable().default(null),
  driveType: z.enum(['MY_DRIVE', 'SHARED_DRIVE']).default('MY_DRIVE'),
  driveSharedDriveId: z.string().nullable().default(null),
  googleClientId: z.string().max(200).default(''),
  setupCompletedAt: isoDateTime.nullable().default(null),
});
export type SchoolProfile = z.infer<typeof schoolProfile>;

export const appSettings = recordMeta.extend({
  theme: z.enum(['light', 'dark', 'system']).default('light'),
  language: languageCode.default('km'),
  autoSync: z.boolean().default(true),
  syncIntervalSeconds: z.number().int().min(30).max(3600).default(120),
  lockTimeoutMinutes: z.number().int().min(1).max(240).default(30),
  showKhmerInReports: z.boolean().default(true),
  defaultReportFormat: z.enum(['xlsx', 'pdf', 'csv']).default('xlsx'),
  lastBackupAt: isoDateTime.nullable().default(null),
  onboardingCompleted: z.boolean().default(false),
});
export type AppSettings = z.infer<typeof appSettings>;

/** OAuth credentials are kept outside domain records (OS keychain / vault). */
export const oauthToken = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().nullable().default(null),
  expiresAt: z.number().int(),
  scope: z.string().default(''),
  tokenType: z.string().default('Bearer'),
});
export type OAuthToken = z.infer<typeof oauthToken>;

/* -------------------------------------------------------------- registry  */

export const inviteToken = recordMeta.extend({
  token: z.string().min(1), purpose: z.enum(['SIGN_UP', 'CONNECT_DRIVE']),
  email: z.string().email(), googleSub: z.string(), schoolId: uuid,
  invitedBy: z.string(), createdById: z.string(), expiresAt: isoDateTime,
  usedAt: isoDateTime.nullable(), status: z.enum(['PENDING', 'USED', 'REVOKED', 'EXPIRED']),
  notes: z.string().default(''),
});
export type InviteToken = z.infer<typeof inviteToken>;

export const notification = recordMeta.extend({
  batchId: uuid,
  senderId: uuid,
  senderName: z.string().min(1).max(160),
  recipientId: uuid,
  recipientName: z.string().min(1).max(160),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(2000),
  readAt: isoDateTime.nullable().default(null),
  clearedAt: isoDateTime.nullable().default(null),
});
export type SchoolNotification = z.infer<typeof notification>;

export const COLLECTIONS = {
  notifications: notification,
  invites: inviteToken,
  students: student,
  studentEnrollments: studentEnrollment,
  guardians: guardian,
  studentGuardians: studentGuardian,
  teachers: teacher,
  staff: staffMember,
  classes: schoolClass,
  subjects: subject,
  teachingAssignments: teachingAssignment,
  homeroomAssignments: homeroomAssignment,
  academicYears: academicYear,
  scheduleEntries: scheduleEntry,
  attendance: attendance,
  examinationScores: examinationScore,
  sickReports: sickReport,
  leaveRequests: leaveRequest,
  calendarEvents: calendarEvent,
  promotionDecisions: promotionDecision,
  yearEndRuns: yearEndRun,
  users: userAccount,
  files: fileRecord,
  auditEvents: auditEvent,
  school: schoolProfile,
  settings: appSettings,
} as const;

export type CollectionName = keyof typeof COLLECTIONS;
export type CollectionSchema = (typeof COLLECTIONS)[CollectionName];
export type EntityOf<K extends CollectionName> = z.infer<(typeof COLLECTIONS)[K]>;
export type AnyRecord = z.infer<typeof recordMeta> & Record<string, unknown>;

export const COLLECTION_NAMES = Object.keys(COLLECTIONS) as CollectionName[];

export function isCollectionName(value: string): value is CollectionName {
  return Object.prototype.hasOwnProperty.call(COLLECTIONS, value);
}

/** Collections that must never appear in general dashboard summaries. */
export const RESTRICTED_COLLECTIONS: CollectionName[] = ['sickReports', 'files'];

/** Collections holding exactly one record. */
export const SINGLETON_COLLECTIONS: CollectionName[] = ['school', 'settings'];

export const SCHEMA_VERSION = 1;
