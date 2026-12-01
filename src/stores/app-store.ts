import { create } from 'zustand';
import type { Actor } from '@/services/db/repository';
import type { SessionRecord } from '@/services/auth/session';
import type {
  SchoolProfile,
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
  bootMessage: string;
  fatalError: string | null;
  dbVersion: number;
  actor: Actor | null;
  session: SessionRecord | null;
  school: SchoolProfile | null;
  settings: EntityOf<'settings'> | null;
  online: boolean;
  authError: string | null;
  recoveryCode: string | null;
  lastActivityAt: number;
  evaluationAllowed: boolean;
  /** Academic year currently focused in the header (session-only filter). */
  selectedYearId: string | null;
  patch: (partial: Partial<AppState>) => void;
}

export const useAppStore = create<AppState>((set) => ({
  phase: 'booting',
  bootMessage: 'Preparing your school workspace…',
  fatalError: null,
  dbVersion: 0,
  actor: null,
  session: null,
  school: null,
  settings: null,
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  authError: null,
  recoveryCode: null,
  lastActivityAt: Date.now(),
  evaluationAllowed: true,
  selectedYearId: null,
  patch: (partial) => set(partial),
}));

export type AppLanguage = LanguageCode;
