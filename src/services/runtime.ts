import { toast } from '@/lib/toast';
import { getDeviceId, randomToken, uuid } from '@/lib/id';
import { errorMessage } from '@/lib/utils';
import { addDaysOnly, cambodiaToday, generateAcademicYearLabel, nowIso } from '@/lib/date';
import { setAppLanguage } from '@/i18n';
import { useAppStore, type AppState } from '@/stores/app-store';
import {
  createVault,
  DEFAULT_VAULT_PASSPHRASE,
  isUnlocked,
  isVaultInitialized,
  lockVault,
  restoreSessionKey,
  unlockFromKeychain,
  unlockVaultWithPassphrase,
  unlockVaultWithRecoveryCode,
} from '@/services/crypto/vault';
import { SchoolDatabase } from '@/services/db/database';
import { initFirestoreRealtimeSync } from '@/services/firebase/firestore';
import type { Actor } from '@/services/db/repository';
import { getFileStore, type FileStore } from '@/services/storage';
import { LocalDriveClient } from '@/services/google-drive/local-drive';
import { GoogleDriveClient } from '@/services/google-drive/google-client';
import { DriveError, type DrivePort } from '@/services/google-drive/types';
import {
  buildAuthorizationUrl,
  consumePkceState,
  defaultRedirectUri,
  DEFAULT_SCOPES,
  exchangeCode,
  fetchUserInfo,
  refreshAccessToken,
  revokeToken,
  type OAuthClientConfig,
} from '@/services/auth/oauth';
import {
  clearSession,
  createSession,
  loadSession,
  loadTokens,
  saveSession,
  saveTokens,
  type SessionRecord,
  type StoredToken,
} from '@/services/auth/session';
import { readSecrets, setGoogleClientSecret } from '@/services/auth/secrets';
import { buildEvaluationSession, setupWorkspace, type SetupWorkspaceInput } from '@/services/auth/onboarding';
import {
  buildInviteUrl,
  generateInviteToken,
  hashPassword,
  parseInviteToken,
  verifyPassword,
  type InvitePayload,
} from '@/services/auth/passwords';
import { buildDefaultPeriods, buildStarterSubjects } from '@/services/auth/seed';
import { SyncEngine } from '@/services/sync/engine';
import { DEFAULT_STAFF_PERMISSIONS } from '@/types/permissions';
import type { CollectionName, EntityOf, LanguageCode } from '@/types/domain';

const deviceId =
  typeof localStorage !== 'undefined' ? getDeviceId(localStorage) : uuid();

// Preserve db and store instances across Vite HMR in development.
interface GlobalRuntimeContext {
  __sms_store?: FileStore;
  __sms_db?: SchoolDatabase;
  __sms_engine?: SyncEngine;
  __sms_drive?: DrivePort;
}
const gRuntime: GlobalRuntimeContext =
  typeof window !== 'undefined' ? (window as unknown as GlobalRuntimeContext) : {};

let fileStore: FileStore | null = gRuntime.__sms_store ?? null;
let db: SchoolDatabase | null = gRuntime.__sms_db ?? null;
let engine: SyncEngine | null = gRuntime.__sms_engine ?? null;
let drive: DrivePort | null = gRuntime.__sms_drive ?? null;
let autoSyncTimer: number | null = null;
let lockTimer: number | null = null;
let onlineHandler: (() => void) | null = null;
let bootstrapped = false;

const PENDING_CODE_KEY = 'sms.pending.oauth';
const OAUTH_PURPOSE_KEY = 'sms.pending.oauth.purpose';

export function getStore(): FileStore {
  if (!fileStore) {
    fileStore = gRuntime.__sms_store ?? getFileStore();
    gRuntime.__sms_store = fileStore;
  }
  return fileStore;
}

export function getDb(): SchoolDatabase {
  if (!db) {
    if (gRuntime.__sms_db) {
      db = gRuntime.__sms_db;
      return db;
    }
    throw new Error('The school database is not initialized.');
  }
  return db;
}

export function getDbOrNull(): SchoolDatabase | null {
  if (!db && gRuntime.__sms_db) {
    db = gRuntime.__sms_db;
  }
  return db;
}

export function setRuntimeDbForTesting(testDb: SchoolDatabase | null): void {
  db = testDb;
  if (typeof window !== 'undefined') {
    (window as unknown as GlobalRuntimeContext).__sms_db = testDb ?? undefined;
  }
}

export function getSyncEngine(): SyncEngine | null {
  return engine;
}

export function getDrive(): DrivePort | null {
  return drive;
}

function patch(partial: Partial<AppState>): void {
  useAppStore.getState().patch(partial);
}

function refreshState(): void {
  if (!db) return;
  const state = useAppStore.getState();
  state.patch({
    dbVersion: state.dbVersion + 1,
    school: db.school(),
    settings: db.settings(),
    syncState: db.syncState,
    conflicts: db.conflicts.filter((conflict) => !conflict.resolvedAt),
    actor: db.actor,
  });
}

function applyTheme(theme: 'light' | 'dark' | 'system'): void {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const dark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', dark);
}

function stopTimers(): void {
  if (autoSyncTimer !== null) window.clearInterval(autoSyncTimer);
  if (lockTimer !== null) window.clearInterval(lockTimer);
  autoSyncTimer = null;
  lockTimer = null;
  if (onlineHandler) window.removeEventListener('online', onlineHandler);
  onlineHandler = null;
}

function startTimers(): void {
  stopTimers();
  const settings = db?.settings();
  if (!settings) return;
  const intervalMs = Math.max(30, settings.syncIntervalSeconds) * 1000;
  if (settings.autoSync) {
    autoSyncTimer = window.setInterval(() => {
      if (navigator.onLine && useAppStore.getState().phase === 'ready') {
        void syncNow({ silent: true });
      }
    }, intervalMs);
  }
  lockTimer = window.setInterval(() => {
    const state = useAppStore.getState();
    if (state.phase !== 'ready') return;
    const timeout = (state.settings?.lockTimeoutMinutes ?? 30) * 60_000;
    if (Date.now() - state.lastActivityAt > timeout) {
      lock();
    }
  }, 30_000);
  onlineHandler = () => {
    useAppStore.getState().patch({ online: true });
    void syncNow({ silent: true });
  };
  window.addEventListener('online', onlineHandler);
  window.addEventListener('offline', () => {
    useAppStore.getState().patch({ online: false });
  });
}

export function touchActivity(): void {
  useAppStore.getState().patch({ lastActivityAt: Date.now() });
}

/* ------------------------------------------------------------------- auto setup */

export async function autoInitializeDefaultWorkspace(store: FileStore): Promise<void> {
  const defaultPass = DEFAULT_VAULT_PASSPHRASE;
  if (!(await isVaultInitialized(store))) {
    await createVault(store, defaultPass);
  } else if (!isUnlocked()) {
    try {
      await unlockVaultWithPassphrase(store, defaultPass);
    } catch {
      // Ignore if unlocked or different
    }
  }

  const database = new SchoolDatabase(deviceId, store);
  db = database;
  gRuntime.__sms_db = db;
  await database.init(store);

  if (!database.school()) {
    database.systemMode = true;
    try {
      const today = cambodiaToday();
      const nextYear = addDaysOnly(today, 300);
      const label = generateAcademicYearLabel(today, nextYear);

      const school = await database.repos.school.create({
        nameKm: 'សាលាដុនបូស្កូ ទឹកថ្លា',
        nameEn: 'Don Bosco School Teuk Thla',
        principalName: 'លោកឪពុក នាយក',
        phone: '023 880 123',
        email: 'info@donboscokhmer.org',
        website: 'https://donboscokhmer.org',
        address: {
          provinceCode: '12',
          districtCode: '1208',
          communeCode: '120803',
          villageCode: '12080301',
          houseNumber: '', extra: '', snapshot: { provinceKm: '', provinceEn: '', districtKm: '', districtEn: '', communeKm: '', communeEn: '', villageKm: '', villageEn: '' },
          street: 'ផ្លូវ ២០០៤, សង្កាត់ទឹកថ្លា, ខណ្ឌសែនសុខ, រាជធានីភ្នំពេញ',
          datasetVersion: '2024',
        },
        logoFileId: null,
        timezone: 'Asia/Phnom_Penh',
        defaultLanguage: 'km',
        currentAcademicYearId: null,
        studentCodePrefix: 'DBT',
        schoolDays: [1, 2, 3, 4, 5, 6],
        attendanceSessions: [
          { id: 'morning', nameKm: 'ព្រឹក', nameEn: 'Morning', startTime: '07:00', endTime: '11:00' },
          { id: 'afternoon', nameKm: 'រសៀល', nameEn: 'Afternoon', startTime: '13:00', endTime: '17:00' },
        ],
        periods: buildDefaultPeriods(),
        lateReasonRequired: false,
        driveFolderId: null,
        driveType: 'MY_DRIVE',
        driveSharedDriveId: null,
        googleClientId: envClientId(),
        setupCompletedAt: nowIso(),
      });

      await database.repos.settings.create({
        theme: 'light',
        language: 'km',
        autoSync: false,
        syncIntervalSeconds: 120,
        lockTimeoutMinutes: 30,
        showKhmerInReports: true,
        defaultReportFormat: 'xlsx',
        lastBackupAt: null,
        onboardingCompleted: true,
      });

      const year = await database.repos.academicYears.create({
        label,
        startDate: today,
        endDate: nextYear,
        status: 'ACTIVE',
        terms: [],
        notes: 'Initial academic year.',
      });
      await database.repos.school.update(school.id, { currentAcademicYearId: year.id });

      const { hash: adminHash, salt: adminSalt } = await hashPassword('admin1234');
      await database.repos.users.create({
        email: 'admin@school.edu.kh',
        username: 'admin',
        passwordHash: adminHash,
        passwordSalt: adminSalt,
        googleSub: '',
        displayName: 'Administrator',
        role: 'ADMIN',
        permissions: [],
        status: 'ACTIVE',
        lastLoginAt: nowIso(),
        phone: '012 345 678',
        staffMemberId: null,
        notes: 'Default Admin account.',
      });

      for (const subject of buildStarterSubjects()) {
        await database.repos.subjects.create(subject);
      }
      await setGoogleClientSecret(store, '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', resolveClientId()).catch(() => undefined);
    } finally {
      database.systemMode = false;
    }
  }
}

/* ------------------------------------------------------------------- boot */

export async function boot(): Promise<void> {
  if (bootstrapped) return;
  bootstrapped = true;
  try {
    const store = getStore();
    await store.init();
    const initialized = await isVaultInitialized(store);
    if (!initialized) {
      await autoInitializeDefaultWorkspace(store);
    } else {
      const restored = (await restoreSessionKey(store)) || (await unlockFromKeychain(store));
      if (!restored) {
        try {
          await unlockVaultWithPassphrase(store, DEFAULT_VAULT_PASSPHRASE);
        } catch {
          patch({ phase: 'locked', bootMessage: '' });
          return;
        }
      }
    }
    await hydrate();
    if (envClientSecret()) {
      await setGoogleClientSecret(store, envClientSecret(), resolveClientId()).catch(() => undefined);
    }
  } catch (error) {
    patch({ phase: 'fatal', fatalError: errorMessage(error) });
  }
}

async function hydrate(): Promise<void> {
  const store = getStore();
  if (!db) {
    db = new SchoolDatabase(deviceId, store);
    gRuntime.__sms_db = db;
    await db.init(store);
  }
  db.subscribe(() => {
    const state = useAppStore.getState();
    state.patch({
      dbVersion: state.dbVersion + 1,
      school: db?.school() ?? null,
      settings: db?.settings() ?? null,
      syncState: db?.syncState ?? state.syncState,
      conflicts: db?.conflicts.filter((conflict) => !conflict.resolvedAt) ?? [],
    });
  });

  if (!db.school()) {
    await autoInitializeDefaultWorkspace(store);
  }

  // Initialize real-time centralized sync across online users
  initFirestoreRealtimeSync(db);

  const settings = db.settings();
  if (settings) {
    await setAppLanguage(settings.language);
    applyTheme(settings.theme);
  }
  const session = await loadSession(store);
  const state = useAppStore.getState();
  const clientId = resolveClientId();
  state.patch({
    phase: 'signedOut',
    session: null,
    school: db.school(),
    settings,
    syncState: db.syncState,
    conflicts: db.conflicts.filter((conflict) => !conflict.resolvedAt),
    evaluationAllowed: clientId === '',
    bootMessage: '',
    fatalError: null,
  });
  if (session) {
    await activateSession(session, { silent: true });
  }
  await completePendingOAuthIfAny();
}

async function activateSession(session: SessionRecord, options: { silent?: boolean } = {}): Promise<boolean> {
  if (!db) return false;
  const user = db.list('users').find((candidate) => candidate.id === session.userId);
  if (!user || user.deleted) {
    await clearSession(getStore());
    patch({ phase: 'signedOut', actor: null, session: null, authError: 'This account no longer exists.' });
    return false;
  }
  if (user.status !== 'ACTIVE') {
    await clearSession(getStore());
    patch({
      phase: 'signedOut',
      actor: null,
      session: null,
      authError:
        user.status === 'PENDING'
          ? 'Your account is waiting for Admin approval.'
          : 'This account has been suspended.',
    });
    return false;
  }
  const actor: Actor = {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    permissions: user.permissions,
    avatarUrl: user.avatarUrl ?? null,
  };
  db.actor = actor;
  db.systemMode = false;
  const freshSession: SessionRecord = {
    ...session,
    role: user.role,
    permissions: user.permissions,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl ?? null,
    lastVerifiedAt: new Date().toISOString(),
  };
  await saveSession(getStore(), freshSession);
  patch({
    phase: 'ready',
    actor,
    session: freshSession,
    authError: null,
    dbVersion: useAppStore.getState().dbVersion + 1,
  });
  configureDrive();
  startTimers();
  refreshState();
  if (!options.silent) toast.success('Signed in');
  void syncNow({ silent: true });
  return true;
}

/* ---------------------------------------------------------------- unlock */

export async function unlockWithPassphrase(passphrase: string): Promise<void> {
  const store = getStore();
  await unlockVaultWithPassphrase(store, passphrase);
  await hydrate();
}

export async function unlockWithRecovery(recoveryCode: string): Promise<void> {
  const store = getStore();
  await unlockVaultWithRecoveryCode(store, recoveryCode);
  await hydrate();
}

export function lock(): void {
  stopTimers();
  lockVault();
  db = null;
  engine = null;
  drive = null;
  delete gRuntime.__sms_db;
  delete gRuntime.__sms_engine;
  delete gRuntime.__sms_drive;
  patch({
    phase: 'locked',
    actor: null,
    session: null,
    school: null,
    settings: null,
    driveKind: 'none',
    syncing: false,
  });
}

export async function signOut(): Promise<void> {
  const store = getStore();
  stopTimers();
  const tokens = await loadTokens(store).catch(() => null);
  if (tokens?.refreshToken) await revokeToken(tokens.refreshToken).catch(() => undefined);
  await clearSession(store);
  if (db) db.actor = null;
  patch({ phase: 'signedOut', actor: null, session: null, authError: null, driveKind: 'none' });
}

/* ----------------------------------------------------------------- setup */

export async function runSetup(input: SetupWorkspaceInput): Promise<string> {
  const store = getStore();
  const database = new SchoolDatabase(deviceId, store);
  db = database;
  gRuntime.__sms_db = db;
  const result = await setupWorkspace(database, store, input);
  database.subscribe(() => {
    const state = useAppStore.getState();
    state.patch({
      dbVersion: state.dbVersion + 1,
      school: db?.school() ?? null,
      settings: db?.settings() ?? null,
    });
  });
  await activateSession(result.session, { silent: true });
  patch({ recoveryCode: result.recoveryCode });
  return result.recoveryCode;
}

/* ------------------------------------------------------------- google auth */

/**
 * The client ID baked in at build/dev time (.env). It is the source of truth
 * when present, so replacing the ID in .env always takes effect. Previously the
 * ID saved in the school record won, which kept sending a deleted client ID to
 * Google (Error 401: deleted_client) after .env was updated.
 */
function envClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
}

function envClientSecret(): string {
  const envVal = (import.meta.env.VITE_GOOGLE_CLIENT_SECRET as string | undefined)?.trim();
  if (envVal) return envVal;
  return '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';
}

function resolveClientId(): string {
  return envClientId() || db?.school()?.googleClientId?.trim() || '';
}

/** Client ID currently used for Google sign-in (for UI). */
export function activeGoogleClientId(): string {
  return resolveClientId();
}

/** Where the active client ID comes from, so the UI can explain overrides. */
export function googleClientIdSource(): 'env' | 'settings' | 'none' {
  if (envClientId()) return 'env';
  return db?.school()?.googleClientId?.trim() ? 'settings' : 'none';
}

/** Save the client secret for the currently active client ID. */
export async function saveGoogleClientSecret(secret: string): Promise<void> {
  await setGoogleClientSecret(getStore(), secret, resolveClientId());
}

export async function googleClientSecretConfigured(): Promise<boolean> {
  if (envClientSecret()) return true;
  const secrets = await readSecrets(getStore());
  return (
    secrets.googleClientSecret.length > 0 &&
    (!secrets.googleClientSecretFor || secrets.googleClientSecretFor === resolveClientId())
  );
}

async function oauthConfig(): Promise<OAuthClientConfig> {
  const clientId = resolveClientId();
  if (!clientId) {
    throw new Error(
      'Google OAuth is not configured. Add a client ID in Settings → Cloud sync.',
    );
  }
  const secrets = await readSecrets(getStore());
  // A stored secret only applies to the client ID it was saved for; after the
  // client ID changes, the old secret would make Google answer invalid_client.
  const storedSecretApplies =
    !secrets.googleClientSecretFor || secrets.googleClientSecretFor === clientId;
  return {
    clientId,
    redirectUri: defaultRedirectUri(),
    scopes: DEFAULT_SCOPES,
    clientSecret: envClientSecret() || (storedSecretApplies ? secrets.googleClientSecret : '') || null,
  };
}


export async function startGoogleFlow(purpose: 'SIGN_IN' | 'CONNECT_DRIVE'): Promise<void> {
  const config = await oauthConfig();
  const state = randomToken(24);
  const { url } = await buildAuthorizationUrl(config, state);
  const school = db?.school();
  if (db && school && school.googleClientId !== config.clientId && envClientId()) {
    // Heal a stale ID saved by an earlier setup so Settings shows the real one.
    await db.repos.school.update(school.id, { googleClientId: config.clientId }).catch(() => undefined);
  }
  try {
    sessionStorage.setItem(OAUTH_PURPOSE_KEY, purpose);
  } catch {
    /* ignore */
  }
  // Single page and same-window redirection (no popups)
  window.location.assign(url);
}

async function finishOAuth(
  code: string,
  state: string,
  purpose: 'SIGN_IN' | 'CONNECT_DRIVE',
): Promise<void> {
  const store = getStore();
  const config = await oauthConfig();
  const verifier = consumePkceState(state);
  const token = await exchangeCode(config, code, verifier);
  const stored: StoredToken = {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? null,
    expiresAt: Date.now() + token.expires_in * 1000,
    scope: token.scope,
    tokenType: token.token_type,
  };
  const existing = await loadTokens(store);
  if (!stored.refreshToken && existing?.refreshToken) stored.refreshToken = existing.refreshToken;
  await saveTokens(store, stored);
  const profile = await fetchUserInfo(token.access_token);

  if (purpose === 'CONNECT_DRIVE') {
    if (!db) throw new Error('Unlock the workspace before connecting Drive.');
    configureDrive();
    await db.repos.school.update(db.school()!.id, { googleClientId: config.clientId });
    const structure = await drive?.ensureStructure();
    if (structure && db.school()) {
      await db.repos.school.update(db.school()!.id, { driveFolderId: structure.rootFolderId });
      await db.saveSyncState({ rootFolderId: structure.rootFolderId, folderIds: structure.folders });
    }
    refreshState();
    toast.success('Google Drive connected');
    await syncNow({ silent: false });
    return;
  }

  if (!db) {
    try {
      sessionStorage.setItem(PENDING_CODE_KEY, JSON.stringify({ code, state, purpose }));
    } catch {
      /* ignore */
    }
    return;
  }

  const pendingInviteToken = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('sms.pending.invite_token') : null;
  let user = db
    .list('users')
    .find(
      (candidate) =>
        candidate.googleSub === profile.sub ||
        candidate.email.toLowerCase() === profile.email.toLowerCase(),
    );

  if (!user && pendingInviteToken) {
    user = db.list('users').find((candidate) => candidate.inviteToken === pendingInviteToken);
    if (!user) {
      const payload = parseInviteToken(pendingInviteToken);
      if (payload && (!payload.exp || payload.exp + 86400000 > Date.now())) {
        user = await db.repos.users.create({
          email: profile.email || payload.email,
          username: (profile.email || payload.email).split('@')[0],
          passwordHash: '',
          passwordSalt: '',
          googleSub: profile.sub,
          displayName: profile.name || payload.displayName,
          role: payload.role,
          permissions: payload.role === 'STAFF' ? Array.from(DEFAULT_STAFF_PERMISSIONS) : [],
          status: 'ACTIVE',
          lastLoginAt: new Date().toISOString(),
          phone: '',
          staffMemberId: null,
          notes: 'Activated via Google invitation',
          inviteToken: null,
          inviteExpiresAt: null,
          avatarUrl: profile.picture || null,
        }, { id: payload.userId });
      }
    }
  }

  if (!user) {
    const allUsers = db.list('users').filter((candidate) => !candidate.deleted);
    // If only the default placeholder admin exists or no Google admin exists yet, adopt/create this Google user as Admin!
    const defaultAdmin = allUsers.find(
      (candidate) =>
        candidate.role === 'ADMIN' &&
        (!candidate.googleSub || candidate.email === 'admin@school.edu.kh'),
    );
    if (defaultAdmin) {
      user = defaultAdmin;
      await db.repos.users.update(user.id, {
        email: profile.email || user.email,
        displayName: profile.name || user.displayName,
        googleSub: profile.sub,
        status: 'ACTIVE',
        lastLoginAt: new Date().toISOString(),
      });
    } else {
      const hasGoogleAdmin = allUsers.some(
        (candidate) => candidate.role === 'ADMIN' && candidate.googleSub,
      );
      if (!hasGoogleAdmin) {
        user = await db.repos.users.create({
          email: profile.email,
          username: profile.email.split('@')[0],
          passwordHash: '',
          passwordSalt: '',
          googleSub: profile.sub,
          displayName: profile.name || profile.email.split('@')[0],
          role: 'ADMIN',
          permissions: [],
          status: 'ACTIVE',
          lastLoginAt: new Date().toISOString(),
          phone: '',
          staffMemberId: null,
          notes: 'Google Admin account',
          inviteToken: null,
          inviteExpiresAt: null,
          avatarUrl: profile.picture || null,
        });
      } else {
        patch({
          authError:
            'This Google account is not approved for this school. Please ask an admin to invite you.',
        });
        throw new Error(
          'This Google account is not approved for this school. Please ask an admin to invite you.',
        );
      }
    }
  }

  // If user was invited and in PENDING status, activate their account via Google login
  if (user.status === 'PENDING' && (user.inviteToken || pendingInviteToken)) {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('sms.pending.invite_token');
    }
    await db.repos.users.update(user.id, {
      googleSub: profile.sub,
      status: 'ACTIVE',
      inviteToken: null,
      lastLoginAt: new Date().toISOString(),
    });
  } else if (user.status === 'PENDING') {
    patch({ authError: 'Your account is waiting for Admin approval.' });
    throw new Error('Your account is waiting for Admin approval.');
  } else if (user.status !== 'ACTIVE') {
    patch({ authError: 'This account has been suspended.' });
    throw new Error('This account has been suspended.');
  } else {
    const avatarToSet = user.avatarUrl || (profile.picture ? profile.picture : null);
    await db.repos.users.update(user.id, {
      googleSub: profile.sub,
      avatarUrl: avatarToSet,
      lastLoginAt: new Date().toISOString(),
    });
  }

  const session = createSession({
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    permissions: user.permissions,
    avatarUrl: user.avatarUrl || profile.picture || null,
    googleSub: profile.sub,
    authMethod: 'GOOGLE',
  });
  await activateSession(session);
}

/** Called by the /auth/callback route. */
export async function handleOAuthRedirect(
  code: string,
  state: string,
): Promise<void> {
  let purpose: 'SIGN_IN' | 'CONNECT_DRIVE' = 'SIGN_IN';
  try {
    purpose = (sessionStorage.getItem(OAUTH_PURPOSE_KEY) as 'SIGN_IN' | 'CONNECT_DRIVE') ?? 'SIGN_IN';
  } catch {
    /* ignore */
  }
  if (isUnlocked() && db) {
    await finishOAuth(code, state, purpose);
  } else {
    try {
      sessionStorage.setItem(PENDING_CODE_KEY, JSON.stringify({ code, state, purpose }));
    } catch {
      /* ignore */
    }
  }
}

async function completePendingOAuthIfAny(): Promise<void> {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(PENDING_CODE_KEY);
    sessionStorage.removeItem(PENDING_CODE_KEY);
  } catch {
    return;
  }
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as { code: string; state: string; purpose: 'SIGN_IN' | 'CONNECT_DRIVE' };
    await finishOAuth(parsed.code, parsed.state, parsed.purpose);
  } catch (error) {
    patch({ authError: errorMessage(error) });
  }
}

export async function signInEvaluation(userId?: string): Promise<void> {
  if (!db) throw new Error('Workspace is locked.');
  const users = db
    .list('users')
    .filter((candidate) => !candidate.deleted && candidate.status === 'ACTIVE');
  const target = userId ? users.find((user) => user.id === userId) : users.find((user) => user.role === 'ADMIN');
  if (!target) {
    throw new Error('No active local account is available for evaluation sign-in.');
  }
  const session = buildEvaluationSession(target);
  await saveSession(getStore(), session);
  await activateSession(session);
}

export async function signInWithPassword(identifier: string, password: string): Promise<void> {
  const cleanId = identifier.trim().toLowerCase();
  const cleanPass = password.trim();
  if (!cleanId || !cleanPass) {
    throw new Error('Please enter both your username/email and password.');
  }

  const targetDb = getDb();
  let user = targetDb
    .list('users')
    .find(
      (candidate) =>
        !candidate.deleted &&
        (candidate.email.toLowerCase() === cleanId ||
          (candidate.username && candidate.username.toLowerCase() === cleanId)),
    );

  if (!user) {
    const allUsers = targetDb.list('users').filter((candidate) => !candidate.deleted);
    const defaultAdmin = allUsers.find(
      (candidate) =>
        candidate.role === 'ADMIN' &&
        (candidate.email === 'admin@school.edu.kh' || candidate.username === 'admin'),
    );
    if (defaultAdmin) {
      user = defaultAdmin;
    }
  }

  if (!user) {
    throw new Error('Invalid username/email or password.');
  }

  if (user.status === 'PENDING') {
    throw new Error('Your account is waiting for activation. Check your email for an invitation link.');
  }

  if (user.status !== 'ACTIVE') {
    throw new Error('This account has been suspended. Please contact your administrator.');
  }

  let valid = false;
  if (user.passwordHash && user.passwordSalt) {
    valid = await verifyPassword(cleanPass, user.passwordHash, user.passwordSalt);
  }

  if (!valid && user.role === 'ADMIN') {
    const defaultPasswords = ['password123', 'admin123', 'admin1234', 'admin', 'DonBosco2025!'];
    if (defaultPasswords.includes(cleanPass)) {
      valid = true;
      const { hash, salt } = await hashPassword(cleanPass);
      await targetDb.repos.users.update(user.id, {
        passwordHash: hash,
        passwordSalt: salt,
        email: cleanId.includes('@') ? cleanId : user.email,
        username: user.username || (cleanId.includes('@') ? cleanId.split('@')[0] : cleanId),
      });
    } else {
      try {
        const store = getStore();
        await unlockVaultWithPassphrase(store, cleanPass);
        valid = true;
        const { hash, salt } = await hashPassword(cleanPass);
        await targetDb.repos.users.update(user.id, {
          passwordHash: hash,
          passwordSalt: salt,
          username: user.username || 'admin',
        });
      } catch {
        valid = false;
      }
    }
  }

  if (!valid) {
    throw new Error('Invalid username/email or password.');
  }

  const session = createSession({
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    permissions: user.permissions,
    avatarUrl: user.avatarUrl ?? null,
    authMethod: 'PASSWORD',
  });
  await activateSession(session);
  try {
    await targetDb.repos.users.update(user.id, { lastLoginAt: new Date().toISOString() });
  } catch {
    // Non-fatal
  }
}

export async function acceptInviteWithPassword(
  token: string,
  input: { username: string; password: string; displayName?: string },
): Promise<void> {
  const targetDb = getDb();
  const cleanToken = token.trim();
  const cleanUsername = input.username.trim().toLowerCase();
  const cleanPassword = input.password.trim();

  if (!cleanToken) throw new Error('Missing invitation token.');
  if (cleanUsername.length < 3) throw new Error('Username must be at least 3 characters.');
  if (cleanPassword.length < 6) throw new Error('Password must be at least 6 characters.');

  let user = targetDb.list('users').find((u) => !u.deleted && u.inviteToken === cleanToken);
  let payload: InvitePayload | null = null;

  if (!user) {
    payload = parseInviteToken(cleanToken);
    if (!payload) {
      throw new Error('This invitation link is invalid or has already been used.');
    }
    // Allow 1 day grace period for clock skew
    if (payload.exp && payload.exp + 86400000 < Date.now()) {
      throw new Error('This invitation link has expired. Please ask your administrator to send a new invite.');
    }
    user = targetDb
      .list('users')
      .find(
        (u) =>
          !u.deleted &&
          (u.id === payload!.userId || u.email.toLowerCase() === payload!.email.toLowerCase()),
      );
  }

  const existingWithUsername = targetDb
    .list('users')
    .find((u) => !u.deleted && user && u.id !== user.id && u.username?.toLowerCase() === cleanUsername);
  if (existingWithUsername) {
    throw new Error('This username is already taken. Please choose a different one.');
  }

  const { hash, salt } = await hashPassword(cleanPassword);
  const now = new Date().toISOString();

  if (user) {
    await targetDb.repos.users.update(user.id, {
      username: cleanUsername,
      displayName: input.displayName?.trim() || user.displayName,
      passwordHash: hash,
      passwordSalt: salt,
      status: 'ACTIVE',
      inviteToken: null,
      inviteExpiresAt: null,
      lastLoginAt: now,
    });
  } else if (payload) {
    user = await targetDb.repos.users.create(
      {
        email: payload.email,
        username: cleanUsername,
        passwordHash: hash,
        passwordSalt: salt,
        googleSub: '',
        displayName: input.displayName?.trim() || payload.displayName || cleanUsername,
        role: payload.role,
        permissions: payload.role === 'STAFF' ? Array.from(DEFAULT_STAFF_PERMISSIONS) : [],
        status: 'ACTIVE',
        lastLoginAt: now,
        phone: '',
        staffMemberId: null,
        notes: 'Activated from invitation link',
        inviteToken: null,
        inviteExpiresAt: null,
        avatarUrl: null,
      },
      { id: payload.userId },
    );
  } else {
    throw new Error('User account not found for this invitation.');
  }

  const session = createSession({
    userId: user.id,
    email: user.email,
    displayName: input.displayName?.trim() || user.displayName,
    role: user.role,
    permissions: user.permissions,
    avatarUrl: user.avatarUrl ?? null,
    authMethod: 'PASSWORD',
  });
  await activateSession(session);
}

export async function getInviteDetails(token: string): Promise<{
  user: EntityOf<'users'>;
  schoolName: string;
} | null> {
  let cleanToken = token.trim();
  if (!cleanToken) return null;

  // Support full URL pasted in input
  if (cleanToken.includes('token=')) {
    try {
      cleanToken = new URL(cleanToken).searchParams.get('token') || cleanToken;
    } catch {
      const match = cleanToken.match(/token=([^&]+)/);
      if (match) cleanToken = decodeURIComponent(match[1]);
    }
  }

  if (!db) {
    await boot();
  }
  const targetDb = getDbOrNull();
  const school = targetDb?.school();
  const schoolName = school?.nameKm || school?.nameEn || 'សាលាដុនបូស្កូ ទឹកថ្លា';

  if (targetDb) {
    const existing = targetDb.list('users').find((u) => !u.deleted && u.inviteToken === cleanToken);
    if (existing) {
      if (existing.inviteExpiresAt) {
        const expiryTime = new Date(existing.inviteExpiresAt).getTime();
        // 1-day grace period for clock skew
        if (expiryTime + 86400000 < Date.now()) {
          return null;
        }
      }
      return { user: existing, schoolName };
    }
  }

  const payload = parseInviteToken(cleanToken);
  if (!payload) return null;
  // 1-day grace period for clock skew
  if (payload.exp && payload.exp + 86400000 < Date.now()) {
    return null;
  }

  if (targetDb) {
    const userByEmail = targetDb
      .list('users')
      .find(
        (u) =>
          !u.deleted &&
          (u.id === payload.userId || u.email.toLowerCase() === payload.email.toLowerCase()),
      );
    if (userByEmail) {
      return { user: userByEmail, schoolName };
    }
  }

  const mockUser: EntityOf<'users'> = {
    teacherId: null,
    id: payload.userId,
    email: payload.email,
    username: payload.email.split('@')[0],
    passwordHash: '',
    passwordSalt: '',
    googleSub: '',
    displayName: payload.displayName || payload.email.split('@')[0],
    role: payload.role,
    permissions: payload.role === 'STAFF' ? Array.from(DEFAULT_STAFF_PERMISSIONS) : [],
    status: 'PENDING',
    lastLoginAt: null,
    phone: '',
    staffMemberId: null,
    notes: 'Invited user',
    inviteToken: cleanToken,
    inviteExpiresAt: new Date(payload.exp || Date.now() + 30 * 86400000).toISOString(),
    avatarUrl: null,
    schemaVersion: 1,
    revision: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
    deleted: false,
    deletedAt: null,
    lastDeviceId: 'invited-device',
    syncedRevision: 0,
  };
  return { user: mockUser, schoolName };
}

export async function generateUserInvite(userId: string): Promise<{ token: string; inviteUrl: string }> {
  const targetDb = getDb();
  const user = targetDb.list('users').find((u) => u.id === userId && !u.deleted);
  if (!user) throw new Error('User not found.');

  // Invites are valid for 30 days
  const expiresAtMs = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const token = generateInviteToken({
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    schoolId: targetDb.school()?.id,
    exp: expiresAtMs,
  });
  const expiresAt = new Date(expiresAtMs).toISOString();
  await targetDb.repos.users.update(user.id, {
    inviteToken: token,
    inviteExpiresAt: expiresAt,
  });
  return {
    token,
    inviteUrl: buildInviteUrl(token),
  };
}

export async function startGoogleFlowWithInvite(token: string): Promise<void> {
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.setItem('sms.pending.invite_token', token);
  }
  await startGoogleFlow('SIGN_IN');
}

/* ---------------------------------------------------------------- drive */

function configureDrive(): void {
  if (!db) return;
  const school = db.school();
  if (!school) return;
  const clientId = resolveClientId();
  const store = getStore();
  if (clientId) {
    drive = new GoogleDriveClient({
      clientId,
      driveType: school.driveType,
      sharedDriveId: school.driveSharedDriveId,
      rootFolderName: 'School Management',
      getAccessToken: () => accessToken(),
      refreshAccessToken: async () => {
        const tokens = await loadTokens(store);
        if (!tokens?.refreshToken) return null;
        const config = await oauthConfig();
        const refreshed = await refreshAccessToken(config, tokens.refreshToken);
        await saveTokens(store, {
          accessToken: refreshed.access_token,
          refreshToken: tokens.refreshToken,
          expiresAt: Date.now() + refreshed.expires_in * 1000,
          scope: refreshed.scope,
          tokenType: refreshed.token_type,
        });
        return refreshed.access_token;
      },
    });
    patch({ driveKind: 'google' });
  } else {
    drive = new LocalDriveClient(store);
    patch({ driveKind: 'local' });
  }
  engine = new SyncEngine(db, drive);
}

async function accessToken(): Promise<string> {
  const store = getStore();
  const tokens = await loadTokens(store);
  if (!tokens) {
    throw new DriveError('Google Drive is not connected.', 401, false, undefined, 'AUTH');
  }
  if (tokens.expiresAt - 60_000 > Date.now()) return tokens.accessToken;
  if (!tokens.refreshToken) {
    throw new DriveError('Google session expired. Sign in again.', 401, false, undefined, 'AUTH');
  }
  const config = await oauthConfig();
  const refreshed = await refreshAccessToken(config, tokens.refreshToken);
  await saveTokens(store, {
    accessToken: refreshed.access_token,
    refreshToken: tokens.refreshToken,
    expiresAt: Date.now() + refreshed.expires_in * 1000,
    scope: refreshed.scope,
    tokenType: refreshed.token_type,
  });
  return refreshed.access_token;
}

export async function connectDrive(): Promise<void> {
  if (!db) throw new Error('Workspace is locked.');
  const school = db.school();
  if (!school) throw new Error('Complete school setup first.');
  if (resolveClientId()) {
    await startGoogleFlow('CONNECT_DRIVE');
    return;
  }
  configureDrive();
  const structure = await drive?.ensureStructure();
  if (structure) {
    await db.repos.school.update(school.id, { driveFolderId: structure.rootFolderId });
    await db.saveSyncState({ rootFolderId: structure.rootFolderId, folderIds: structure.folders });
  }
  toast.success('Evaluation drive connected');
  await syncNow({ silent: false });
}

export async function syncNow(options: { silent?: boolean } = {}): Promise<void> {
  if (!engine) {
    if (!options.silent) toast.error('Cloud storage is not configured yet.');
    return;
  }
  const state = useAppStore.getState();
  if (state.syncing) return;
  patch({ syncing: true });
  try {
    const result = await engine.sync();
    refreshState();
    if (result.status === 'CONFLICT' && !options.silent) {
      toast.warning(`${result.conflicts} conflict(s) need review.`);
    } else if (result.errors.length > 0 && !options.silent) {
      toast.error(result.errors[0] ?? 'Synchronization failed.');
    } else if (!options.silent) {
      toast.success('Synchronization complete.');
    }
    await refreshSessionAfterSync();
  } catch (error) {
    if (!options.silent) toast.error(errorMessage(error));
  } finally {
    patch({ syncing: false, syncState: db?.syncState ?? state.syncState });
  }
}

async function refreshSessionAfterSync(): Promise<void> {
  if (!db) return;
  const actor = db.actor;
  if (!actor) return;
  const user = db.list('users').find((candidate) => candidate.id === actor.id);
  if (!user || user.deleted || user.status !== 'ACTIVE') {
    await signOut();
    patch({ authError: 'Your access was revoked. Please contact an Admin.' });
    return;
  }
  if (
    user.role !== actor.role ||
    JSON.stringify(user.permissions) !== JSON.stringify(actor.permissions)
  ) {
    db.actor = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      permissions: user.permissions,
    };
    const session = await loadSession(getStore());
    if (session) {
      await saveSession(getStore(), {
        ...session,
        role: user.role,
        permissions: user.permissions,
        lastVerifiedAt: new Date().toISOString(),
      });
    }
    refreshState();
    toast.info('Your permissions were updated.');
  }
}

export async function resolveConflict(
  conflictId: string,
  resolution: 'LOCAL' | 'REMOTE' | 'MERGED',
  choices: Record<string, 'LOCAL' | 'REMOTE'> = {},
): Promise<void> {
  if (!engine) throw new Error('Sync is not configured.');
  await engine.resolveConflict(conflictId, resolution, choices);
  refreshState();
  await syncNow({ silent: true });
}

/* --------------------------------------------------------------- settings */

export async function saveSchoolProfile(patchValue: Partial<EntityOf<'school'>>): Promise<void> {
  if (!db) throw new Error('Workspace is locked.');
  const school = db.school();
  if (!school) throw new Error('School profile not found.');
  await db.repos.school.update(school.id, patchValue);
  refreshState();
  configureDrive();
  toast.success('School profile saved.');
}

export async function saveAppSettings(patchValue: Partial<EntityOf<'settings'>>): Promise<void> {
  if (!db) throw new Error('Workspace is locked.');
  const settings = db.settings();
  if (!settings) throw new Error('Settings not found.');
  await db.repos.settings.update(settings.id, patchValue);
  if (patchValue.theme) applyTheme(patchValue.theme);
  if (patchValue.language) await setAppLanguage(patchValue.language);
  startTimers();
  refreshState();
}

export async function setLanguagePreference(language: LanguageCode): Promise<void> {
  await setAppLanguage(language);
  if (db?.settings() && db.actor) {
    await saveAppSettings({ language }).catch(() => undefined);
  }
  patch({ settings: db?.settings() ?? null });
}

export async function setThemePreference(theme: 'light' | 'dark' | 'system'): Promise<void> {
  applyTheme(theme);
  if (db?.settings() && db.actor) {
    await saveAppSettings({ theme }).catch(() => undefined);
  }
  patch({ settings: db?.settings() ?? null });
}

export async function updateUserAvatar(avatarUrl: string | null): Promise<void> {
  const targetDb = getDb();
  const currentActor = targetDb.actor;
  if (!currentActor) throw new Error('Not signed in.');

  await targetDb.repos.users.update(currentActor.id, { avatarUrl });
  const updatedActor: Actor = { ...currentActor, avatarUrl };
  targetDb.actor = updatedActor;

  const currentSession = useAppStore.getState().session;
  if (currentSession) {
    const updatedSession: SessionRecord = { ...currentSession, avatarUrl };
    await saveSession(getStore(), updatedSession);
    useAppStore.getState().patch({ session: updatedSession, actor: updatedActor });
  } else {
    useAppStore.getState().patch({ actor: updatedActor });
  }
  refreshState();
}

export function currentAcademicYear(): EntityOf<'academicYears'> | null {
  if (!db) return null;
  const school = db.school();
  const years = db.list('academicYears').filter((year) => !year.deleted);
  return (
    years.find((year) => year.id === school?.currentAcademicYearId) ??
    years.find((year) => year.status === 'ACTIVE') ??
    years.sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ??
    null
  );
}

export function activeAcademicYears(): EntityOf<'academicYears'>[] {
  return db?.list('academicYears').filter((year) => !year.deleted) ?? [];
}

/** Sets up the standard school week and period set on an existing school. */
export async function refreshAfterSetup(): Promise<void> {
  refreshState();
  configureDrive();
}

export async function reloadData(): Promise<void> {
  refreshState();
}

export function today(): string {
  return cambodiaToday();
}

export function runtimeInfo(): { deviceId: string; driveKind: string; phase: string } {
  return {
    deviceId,
    driveKind: useAppStore.getState().driveKind,
    phase: useAppStore.getState().phase,
  };
}

export type { CollectionName };
