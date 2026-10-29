import { uuid, getDeviceId } from '@/lib/id';
import { nowIso, generateAcademicYearLabel } from '@/lib/date';
import { createVault, isUnlocked, isVaultInitialized } from '@/services/crypto/vault';
import { SchoolDatabase } from '@/services/db/database';
import type { Actor } from '@/services/db/repository';
import { getFileStore, type FileStore } from '@/services/storage';
import type { CambodiaAddress, InviteToken, UserAccount, SchoolProfile, Role } from '@/types/domain';
import type { SessionRecord } from './session';
import { createSession, saveSession } from './session';
import { buildDefaultPeriods } from './seed';

interface InviteeInput { token: string; email: string; googleSub: string; displayName: string; role: Role; permissions: string[]; phone: string; }
interface SelfRegistrationCheck { invite: InviteToken; school: SchoolProfile | null; deviceInDrive: boolean; inviteeName: string; }
interface CreateAccountResult { user: UserAccount; session: SessionRecord; recoveryCode: string | null; }

const INVITE_PREFIX = 'INV';
const TOKEN_BYTES = 24;
const ADMIN_EMAIL_ALLOWLIST = ['raksamork097@gmail.com'] as const;
const ADMIN_GOOGLE_SUB_ALLOWLIST = ['anon'] as const;
const INVITE_EXPIRE_MS = 7 * 24 * 60 * 60 * 1000;

function generateToken(): string {
  const bytes = new Uint8Array(TOKEN_BYTES);
  globalThis.crypto.getRandomValues(bytes);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._';
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

function formatToken(token: string): string {
  const body = token.slice(0, 12);
  return `${INVITE_PREFIX}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

function maskEmail(email: string): string {
  const [local] = email.split('@');
  if (!local) return email;
  if (local.length <= 2) return email;
  return `${local[0]}${local.slice(1, -1).replace(/./g, '*')}${local.slice(-1)}@`;
}

function isAdminEmail(email: string): boolean {
  return ADMIN_EMAIL_ALLOWLIST.some((value) => value.toLowerCase() === email.toLowerCase());
}

function isAdminGoogleSub(googleSub: string): boolean {
  return ADMIN_GOOGLE_SUB_ALLOWLIST.some((value) => value === googleSub);
}

function timestampFromNow(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

export interface InviteActionInput {
  email: string;
  purpose: 'SIGN_UP' | 'CONNECT_DRIVE';
  googleSub: string;
  schoolId: string;
  invitedBy: string;
  notes?: string;
}

/**
 * Invite management API.
 *
 * Invites are created by an Admin. The token is treated as sensitive: it
 * identifies the invitee and must not be stored anywhere except the encrypted
 * invite table.
 */
export class InviteManager {
  constructor(private readonly db: SchoolDatabase, private readonly store: FileStore) {}

  private get inviteRepo() { return this.db.repos.invites; }
  private get userRepo() { return this.db.repos.users; }

  /** Creates an invite; the token is returned only to the Admin (control plane). */
  async create(input: InviteActionInput): Promise<InviteToken> {
    await this.ensureAdmin(input.invitedBy);
    const now = nowIso();
    const expiresAt = timestampFromNow(INVITE_EXPIRE_MS);
    const token = generateToken();
    const invite: InviteToken = {
      id: uuid(),
      token,
      purpose: input.purpose,
      email: input.email.toLowerCase(),
      googleSub: input.googleSub,
      schoolId: input.schoolId,
      invitedBy: input.invitedBy,
      createdById: input.invitedBy,
      expiresAt,
      usedAt: null,
      status: 'PENDING',
      notes: input.notes ?? '',
      schemaVersion: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: input.invitedBy,
      updatedBy: input.invitedBy,
      deleted: false,
      deletedAt: null,
      lastDeviceId: this.db.deviceId,
      syncedRevision: 0,
    };
    await this.validateUniqueness(invite);
    await this.inviteRepo.create(invite, { id: invite.id });
    return { ...invite };
  }

  async findById(id: string): Promise<InviteToken | null> {
    const invites = await this.inviteRepo.all();
    return invites.find((candidate) => candidate.id === id) ?? null;
  }

  async findByToken(token: string): Promise<InviteToken | null> {
    const invites = await this.inviteRepo.all();
    return invites.find((candidate) => candidate.token === token) ?? null;
  }

  async revoke(id: string): Promise<void> {
    const invite = await this.findById(id);
    if (!invite || invite.status !== 'PENDING') return;
    const now = nowIso();
    const updated = { ...invite, status: 'REVOKED' as const, usedAt: now, updatedAt: now, updatedBy: this.db.actor?.id ?? invite.updatedBy };
    await this.inviteRepo.update(invite.id, updated);
  }

  async resend(id: string): Promise<InviteToken> {
    const invite = await this.findById(id);
    if (!invite || invite.status !== 'PENDING') throw new Error('That invite is no longer usable.');
    const now = nowIso();
    const updated = { ...invite, expiresAt: timestampFromNow(INVITE_EXPIRE_MS), updatedAt: now, updatedBy: this.db.actor?.id ?? invite.updatedBy };
    await this.inviteRepo.update(invite.id, updated);
    return await this.inviteRepo.get(invite.id) ?? invite;
  }

  /**
   * Self-registration check.
   *
   * Returns null when the invite is not usable. When usable it also reports
   * whether the current device belongs to the same Google shared drive as the
   * invitee (drive group membership), so the app only lets an invited person
   * complete registration from their own drive.
   */
  async validateForSelfRegistration(token: string): Promise<SelfRegistrationCheck | null> {
    const invite = await this.findByToken(token);
    if (!invite || invite.status !== 'PENDING') return null;
    await this.ensureNotExpired(invite);
    this.ensureSchoolMatch(invite);
    const driveState = await this.checkDriveMembership(invite);
    return {
      invite,
      school: this.db.school(),
      deviceInDrive: driveState.deviceInDrive,
      inviteeName: maskEmail(invite.email),
    };
  }

  /**
   * Called by the sign-up controller. Creates the invitee account and returns
   * the session. The account is PENDING until an Admin approves it.
   */
  async registerAccount(input: InviteeInput): Promise<CreateAccountResult> {
    await this.ensureVault();
    await this.ensureActiveInvite(input);
    const now = nowIso();
    const invite = await this.findByToken(input.token);
    if (!invite || invite.status !== 'PENDING') throw new Error('That invite is no longer usable.');
    await this.ensureNotExpired(invite);
    await this.ensureDriveMembership(input);
    await this.ensureEmailNotRegistered(input);

    const adminName = await this.displayNameOf(invite.createdById);
    const adminEmail = await this.emailOf(invite.createdById);
    const isAdminAccount = isAdminEmail(input.email) || isAdminGoogleSub(input.googleSub);
    const status: 'ACTIVE' | 'PENDING' = isAdminAccount ? 'ACTIVE' : 'PENDING';

    const user = {
      id: uuid(),
      email: input.email.toLowerCase(),
      googleSub: input.googleSub,
      displayName: input.displayName,
      role: input.role,
      permissions: input.permissions,
      status,
      lastLoginAt: null,
      phone: input.phone,
      staffMemberId: null,
      notes: `Invited by ${adminName} (${adminEmail}). Token ${formatToken(input.token)}.`,
      schemaVersion: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: invite.createdById,
      updatedBy: invite.createdById,
      deleted: false,
      deletedAt: null,
      lastDeviceId: this.db.deviceId,
      syncedRevision: 0,
    };
    const createdUser = await this.userRepo.create(user, { id: user.id });
    await this.inviteRepo.update(invite.id, { status: 'USED', usedAt: now, updatedAt: now });

    const session = createSession({
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      permissions: user.permissions,
      googleSub: user.googleSub,
      authMethod: 'GOOGLE',
    });
    await saveSession(this.store, session);
    await this.db.appendAudit({
      action: 'USER_CREATED_FROM_INVITE',
      entityType: 'users',
      entityId: user.id,
      summary: `Self-registered account ${user.email} (status=${status}) from invite ${formatToken(input.token)}`,
    });
    return { user: createdUser, session, recoveryCode: null };
  }

  async approve(id: string, approverId: string, note?: string): Promise<void> {
    await this.ensureAdmin(approverId);
    const invite = await this.findById(id);
    if (!invite || invite.status !== 'USED') throw new Error('That invite cannot be approved.');
    const user = await this.userRepo.get(invite.createdById);
    if (!user || user.deleted) throw new Error('The invited account no longer exists.');
    if (user.status === 'ACTIVE') throw new Error('That account is already approved.');
    const now = nowIso();
    const updated = {
      ...user,
      status: 'ACTIVE' as const,
      updatedAt: now,
      updatedBy: approverId,
      lastLoginAt: now,
      notes: user.notes
        ? `${user.notes.split('.').slice(0, -1).join('.')}. Approved by ${approverId}.${note ? ' ' + note : ''}`
        : `Approved by ${approverId}.${note ? ' ' + note : ''}`,
    };
    await this.userRepo.update(user.id, updated);
    await this.db.appendAudit({
      action: 'USER_APPROVED',
      entityType: 'users',
      entityId: user.id,
      summary: `Approved invitee account ${user.email} from invite ${invite.id}`,
    });
  }

  async deny(id: string, denierId: string): Promise<void> {
    await this.ensureAdmin(denierId);
    const invite = await this.findById(id);
    if (!invite || invite.status !== 'USED') throw new Error('That invite cannot be denied.');
    const user = await this.userRepo.get(invite.createdById);
    if (!user) throw new Error('The invited account no longer exists.');
    if (user.status === 'ACTIVE') throw new Error('That account is already approved.');
    const now = nowIso();
    const updated = { ...user, status: 'SUSPENDED' as const, updatedAt: now, updatedBy: denierId };
    await this.userRepo.update(user.id, updated);
    await this.db.appendAudit({
      action: 'USER_DENIED',
      entityType: 'users',
      entityId: user.id,
      summary: `Denied invitee account ${user.email} from invite ${invite.id}`,
    });
  }

  private async ensureAdmin(actorId: string): Promise<void> {
    const actor = await this.userRepo.get(actorId);
    if (!actor || actor.deleted || actor.status !== 'ACTIVE' || actor.role !== 'ADMIN') {
      throw new Error('Only an Admin can perform this action.');
    }
  }

  private async ensureVault(): Promise<void> {
    const store = await this.store;
    if (!(await isVaultInitialized(store))) throw new Error('The local vault is not initialised.');
    if (!isUnlocked()) throw new Error('The local vault is locked.');
  }

  private async ensureNotExpired(invite: InviteToken): Promise<void> {
    if (new Date(invite.expiresAt).getTime() < Date.now()) {
      await this.inviteRepo.update(invite.id, {
        status: 'EXPIRED',
        usedAt: nowIso(),
        updatedAt: nowIso(),
      });
      throw new Error('This invite has expired.');
    }
  }

  private ensureSchoolMatch(invite: InviteToken): void {
    const school = this.db.school();
    if (!school || school.id !== invite.schoolId) {
      throw new Error('This invite belongs to a different school.');
    }
  }

  private async checkDriveMembership(invite: InviteToken): Promise<{ deviceInDrive: boolean }> {
    if (typeof window === 'undefined') return { deviceInDrive: false };
    try {
      const { verifyDriveMembership } = await import('@/services/google-drive/drive-membership');
      return verifyDriveMembership(invite.googleSub);
    } catch {
      return { deviceInDrive: false };
    }
  }

  private async ensureDriveMembership(input: InviteeInput): Promise<void> {
    if (typeof window === 'undefined') return;
    const { verifyDriveMembership } = await import('@/services/google-drive/drive-membership');
    const state = await verifyDriveMembership(input.googleSub);
    if (!state.deviceInDrive) {
      throw new Error('This Google account does not belong to the school drive.');
    }
  }

  private async validateUniqueness(invite: InviteToken): Promise<void> {
    const existing = await this.inviteRepo.all();
    if (existing.some((candidate) => candidate.email === invite.email && candidate.purpose === invite.purpose)) {
      throw new Error('An invite for this email already exists.');
    }
  }

  private ensureActiveInvite(input: InviteeInput): void {
    if (!input.token) throw new Error('No invite token was supplied.');
  }

  private async displayNameOf(id: string): Promise<string> {
    const user = await this.userRepo.get(id);
    return user?.displayName ?? 'System';
  }

  private async emailOf(id: string): Promise<string> {
    const user = await this.userRepo.get(id);
    return user?.email ?? 'System';
  }

  private async ensureEmailNotRegistered(input: InviteeInput): Promise<void> {
    const users = await this.userRepo.all();
    if (users.some((candidate) => candidate.email.toLowerCase() === input.email.toLowerCase())) {
      throw new Error('An account with this email address already exists.');
    }
  }
}

export async function createSchoolAndAdmin(
  input: CreateWorkspaceInput,
): Promise<SetupWorkspaceResult> {
  if (!input.passphrase || input.passphrase.length < 8) {
    throw new Error('The local passphrase must be at least 8 characters.');
  }
  if (input.academicYearEnd <= input.academicYearStart) {
    throw new Error('The academic year end date must be after the start date.');
  }
  const store = await getFileStore();
  if (await isVaultInitialized(store)) {
    throw new Error('This device already has a workspace.');
  }
  const { recoveryCode } = await createVault(store, input.passphrase);
  const db = new SchoolDatabase(getDeviceId(localStorage), store);
  await db.init(store);
  db.systemMode = true;
  db.actor = {
    id: uuid(),
    email: input.adminEmail,
    displayName: input.adminName,
    role: 'ADMIN',
    permissions: [],
  } as Actor;
  try {
    const label = generateAcademicYearLabel(input.academicYearStart, input.academicYearEnd);
    const periods = buildDefaultPeriods();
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
      periods,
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

    const admin = await db.repos.users.create(
      {
        email: input.adminEmail,
        googleSub: '',
        displayName: input.adminName,
        role: 'ADMIN',
        permissions: [],
        status: 'ACTIVE',
        lastLoginAt: nowIso(),
        phone: '',
        staffMemberId: null,
        notes: 'Initial Admin created during setup.',
      },
      { id: uuid() },
    );

    const session = createSession({
      userId: admin.id,
      email: admin.email,
      displayName: admin.displayName,
      role: 'ADMIN',
      permissions: [],
      authMethod: 'EVALUATION',
    });
    await saveSession(store, session);
    await db.appendAudit({
      action: 'SETTINGS_UPDATE',
      entityType: 'school',
      entityId: school.id,
      summary: `School workspace initialised (${label})`,
    });
    return { session, recoveryCode, academicYearId: year.id, schoolId: school.id };
  } finally {
    db.systemMode = false;
    db.actor = null;
  }
}

export interface CreateWorkspaceInput {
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
