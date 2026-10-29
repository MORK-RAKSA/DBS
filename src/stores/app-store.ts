import { create } from 'zustand';
import type { Actor } from '@/services/db/repository';
import type { SessionRecord } from '@/services/auth/session';
import type {
  ConflictRecord,
  SchoolProfile,
  SyncState,
  EntityOf,
} from '@/types/domain';
import type { LanguageCode } from '@/types/domain';

export type AppPhase =
  | 'booting'
  | 'setup'
  | 'locked'
  | 'signedOut'
  | 'ready'
  | 'fatal';

export interface AppState {
  phase: AppPhase;
  previewState: 'none' | 'loading' | 'active' | 'removed' | 'error';
  bootMessage: string;
  fatalError: string | null;
  dbVersion: number;
  actor: Actor | null;
  session: SessionRecord | null;
  school: SchoolProfile | null;
  settings: EntityOf<'settings'> | null;
  syncState: SyncState;
  conflicts: ConflictRecord[];
  driveKind: 'google' | 'local' | 'none';
  syncing: boolean;
  online: boolean;
  authError: string | null;
  recoveryCode: string | null;
  lastActivityAt: number;
  evaluationAllowed: boolean;
  /** Academic year currently focused in the header (session-only filter). */
  selectedYearId: string | null;
  patch: (partial: Partial<AppState>) => void;
}

const initialSyncState: SyncState = {
  lastSyncAt: null,
  lastPushAt: null,
  lastPullAt: null,
  drivePageToken: null,
  driveChangesToken: null,
  status: 'OFFLINE',
  lastError: '',
  conflictCount: 0,
  pendingCount: 0,
  rootFolderId: null,
  folderIds: {},
  retryCount: 0,
};

export const useAppStore = create<AppState>((set) => ({
  phase: 'booting',
  previewState: 'none',
  bootMessage: 'Preparing your school workspace…',
  fatalError: null,
  dbVersion: 0,
  actor: null,
  session: null,
  school: null,
  settings: null,
  syncState: initialSyncState,
  conflicts: [],
  driveKind: 'none',
  syncing: false,
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  authError: null,
  recoveryCode: null,
  lastActivityAt: Date.now(),
  evaluationAllowed: true,
  selectedYearId: null,
  patch: (partial) => set(partial),
}));

export type AppLanguage = LanguageCode;
