import { uuid } from '@/lib/id';
import { nowIso } from '@/lib/date';
import { cambodiaToday, generateAcademicYearLabel } from '@/lib/date';
import { createVault, isUnlocked, isVaultInitialized } from '@/services/crypto/vault';
import type { SchoolDatabase } from '@/services/db/database';
import type { Actor } from '@/services/db/repository';
import type { FileStore } from '@/services/storage';
import type { CambodiaAddress, Role } from '@/types/domain';
import { createSession, saveSession } from './session';
import type { SessionRecord } from './session';
import { buildDefaultPeriods } from './seed';
import { hashPassword } from './passwords';

export interface SetupWorkspaceInput {
  schoolNameKm: string;
  schoolNameEn: string;
  principalName: string;
  schoolPhone: string;
  schoolEmail: string;
  address: CambodiaAddress;
  studentCodePrefix: string;
  adminName: string;
  adminEmail: string;
  passphrase: string;
  academicYearStart: string;
  academicYearEnd: string;
  seedSubjects: boolean;
}

export interface SetupWorkspaceResult {
  session: SessionRecord;
  recoveryCode: string;
  academicYearId: string;
  schoolId: string;
}

/** First-run setup. Only the genuine first launch reaches this path; no school
 * form is replayed on later logins. */
export async function setupWorkspace(
  db: SchoolDatabase,
  store: FileStore,
  input: SetupWorkspaceInput,
): Promise<SetupWorkspaceResult> {
  if (!input.passphrase || input.passphrase.length < 8) {
    throw new Error('The local passphrase must be at least 8 characters.');
  }
  if (input.academicYearEnd <= input.academicYearStart) {
    throw new Error('The academic year end date must be after the start date.');
  }
  const adminId = uuid();
  const setupActor: Actor = {
    id: adminId,
    email: input.adminEmail,
    displayName: input.adminName || 'Administrator',
    role: 'ADMIN',
    permissions: [],
  };

  let recoveryCode = '';
  if (!(await isVaultInitialized(store))) {
    const vault = await createVault(store, input.passphrase);
    recoveryCode = vault.recoveryCode;
  }
  if (!isUnlocked()) {
    throw new Error('Unlock the local workspace before completing setup.');
  }
  await db.init(store);
  db.systemMode = true;
  db.actor = setupActor;
  try {
    const label = generateAcademicYearLabel(input.academicYearStart, input.academicYearEnd);
    const periodSet = buildDefaultPeriods();
    const school = await db.repos.school.create({
      nameKm: input.schoolNameKm,
      nameEn: input.schoolNameEn,
      principalName: input.principalName,
      phone: input.schoolPhone,
      email: input.schoolEmail,
      website: '',
      address: input.address,
      logoFileId: null,
      timezone: 'Asia/Phnom_Penh',
      defaultLanguage: 'km',
      currentAcademicYearId: null,
      studentCodePrefix: input.studentCodePrefix.toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'DBT',
      schoolDays: [1, 2, 3, 4, 5, 6],
      attendanceSessions: [
        { id: 'morning', nameKm: 'ព្រឹក', nameEn: 'Morning', startTime: '07:00', endTime: '11:00' },
        { id: 'afternoon', nameKm: 'រសៀល', nameEn: 'Afternoon', startTime: '13:00', endTime: '17:00' },
      ],
      periods: periodSet,
      lateReasonRequired: false,
      driveFolderId: null,
      driveType: 'MY_DRIVE',
      driveSharedDriveId: null,
      googleClientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '',
      setupCompletedAt: nowIso(),
    });

    await db.repos.settings.create({
      theme: 'light',
      language: 'km',
      autoSync: true,
      syncIntervalSeconds: 120,
      lockTimeoutMinutes: 30,
      showKhmerInReports: true,
      defaultReportFormat: 'xlsx',
      lastBackupAt: null,
      onboardingCompleted: true,
    });

    const year = await db.repos.academicYears.create({
      label,
      startDate: input.academicYearStart,
      endDate: input.academicYearEnd,
      status: 'ACTIVE',
      terms: [],
      notes: 'Created during first-run setup.',
    });
    await db.repos.school.update(school.id, { currentAcademicYearId: year.id });

    const { hash, salt } = await hashPassword(input.passphrase);
    await db.repos.users.create({
      email: input.adminEmail,
      username: 'admin',
      passwordHash: hash,
      passwordSalt: salt,
      googleSub: '',
      displayName: input.adminName || 'Administrator',
      role: 'ADMIN',
      permissions: [],
      status: 'ACTIVE',
      lastLoginAt: nowIso(),
      phone: '',
      staffMemberId: null,
      notes: 'Initial Admin created during setup.',
    }, { id: adminId });

    if (input.seedSubjects) {
      const { buildStarterSubjects } = await import('./seed');
      for (const subject of buildStarterSubjects()) {
        await db.repos.subjects.create(subject);
      }
    }

    const session = createSession({
      userId: adminId,
      email: input.adminEmail,
      displayName: input.adminName || 'Administrator',
      role: 'ADMIN',
      permissions: [],
      authMethod: 'EVALUATION',
    });
    await saveSession(store, session);
    await db.appendAudit({
      action: 'SETTINGS_UPDATE',
      entityType: 'school',
      entityId: school.id,
      summary: 'School workspace initialised (' + label + ')',
    });
    return { session, recoveryCode, academicYearId: year.id, schoolId: school.id };
  } finally {
    db.systemMode = false;
    db.actor = null;
  }
}

/** Creates a session for an existing active account (evaluation mode only). */
export function buildEvaluationSession(user: {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  permissions: string[];
}): SessionRecord {
  return createSession({
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    permissions: user.permissions,
    authMethod: 'EVALUATION',
  });
}

/** Today's date in Cambodia, used as the default enrollment date. */
export function todayForSetup(): string {
  return cambodiaToday();
}
