import { SchoolDatabase } from '@/services/db/database';
import { setupWorkspace } from '@/services/auth/onboarding';
import { createMemoryStore, type FileStore } from '@/services/storage';
import { emptyAddress } from '@/data/cambodia';
import type { Actor, CreateInput } from '@/services/db/repository';

export const TEST_YEAR_START = '2026-01-05';
export const TEST_YEAR_END = '2026-03-31';
export const NEXT_YEAR_START = '2026-10-01';
export const NEXT_YEAR_END = '2027-03-31';

export interface TestWorkspace {
  db: SchoolDatabase;
  store: FileStore;
  actor: Actor;
  yearId: string;
  schoolId: string;
  adminUserId: string;
}

export async function createTestWorkspace(
  options: { start?: string; end?: string } = {},
): Promise<TestWorkspace> {
  const store = createMemoryStore();
  const db = new SchoolDatabase('device-test-a', store);
  const result = await setupWorkspace(db, store, {
    schoolNameKm: 'សាលាតេស្ត',
    schoolNameEn: 'Test School',
    principalName: 'Principal',
    schoolPhone: '012345678',
    schoolEmail: 'school@example.com',
    address: emptyAddress('test'),
    studentCodePrefix: 'TST',
    adminName: 'Admin User',
    adminEmail: 'admin@example.com',
    passphrase: 'correct horse battery',
    academicYearStart: options.start ?? TEST_YEAR_START,
    academicYearEnd: options.end ?? TEST_YEAR_END,
    seedSubjects: true,
  });
  const actor: Actor = {
    id: result.session.userId,
    email: result.session.email,
    displayName: result.session.displayName,
    role: result.session.role,
    permissions: result.session.permissions,
  };
  db.actor = actor;
  return {
    db,
    store,
    actor,
    yearId: result.academicYearId,
    schoolId: result.schoolId,
    adminUserId: result.session.userId,
  };
}

export function studentPayload(
  _db: SchoolDatabase,
  overrides: Partial<CreateInput<'students'>> = {},
): CreateInput<'students'> {
  return {
    studentCode: `S-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    khmerName: 'សុខ សុភា',
    englishName: 'Sok Sophea',
    gender: 'FEMALE',
    dateOfBirth: '2014-05-12',
    placeOfBirth: 'Phnom Penh',
    nationality: 'Khmer',
    address: emptyAddress('test'),
    photoFileId: null,
    enrollmentDate: TEST_YEAR_START,
    status: 'ACTIVE',
    notes: '',
    documentFileIds: [],
    emergencyContacts: [],
    ...overrides,
  };
}

export async function createStudent(
  db: SchoolDatabase,
  overrides: Partial<CreateInput<'students'>> = {},
) {
  return db.repos.students.create(studentPayload(db, overrides));
}

export async function createClass(
  db: SchoolDatabase,
  academicYearId: string,
  overrides: Partial<CreateInput<'classes'>> = {},
) {
  return db.repos.classes.create({
    label: 'A',
    gradeNumber: 5,
    academicYearId,
    room: '101',
    capacity: 45,
    homeroomTeacherId: null,
    status: 'ACTIVE',
    notes: '',
    ...overrides,
  });
}

export async function enroll(
  db: SchoolDatabase,
  studentId: string,
  academicYearId: string,
  gradeNumber: number,
  classId: string | null,
) {
  return db.repos.studentEnrollments.create({
    studentId,
    academicYearId,
    gradeNumber,
    classId,
    status: 'ACTIVE',
    enrolledAt: TEST_YEAR_START,
    endedAt: null,
    outcome: null,
    notes: '',
  });
}

export async function createAttendance(
  db: SchoolDatabase,
  input: {
    studentId: string;
    classId: string;
    academicYearId: string;
    date: string;
    status?: CreateInput<'attendance'>['status'];
    reason?: string;
    sessionId?: string;
  },
) {
  return db.repos.attendance.create({
    studentId: input.studentId,
    classId: input.classId,
    academicYearId: input.academicYearId,
    date: input.date,
    sessionId: input.sessionId ?? 'morning',
    periodId: null,
    status: input.status ?? 'PRESENT',
    reason: input.reason ?? '',
    authorizationDetails: input.status === 'EXCUSED_LEAVE' ? 'Principal approved' : '',
    note: '',
    sickReportId: null,
    leaveRequestId: null,
  });
}
