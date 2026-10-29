import { vi } from 'vitest';

// Repository tests must never contact the configured school cloud.
vi.mock('@/services/firebase/firestore', () => ({
  syncRecordToFirestore: vi.fn(async () => {}),
  deleteRecordFromFirestore: vi.fn(async () => {}),
  initFirestoreRealtimeSync: vi.fn(() => () => {}),
  getFirestoreInstance: vi.fn(() => null),
  getFirebaseConfig: vi.fn(() => null),
  saveFirebaseConfig: vi.fn(),
  isFirestoreConnected: vi.fn(() => false),
  migrateAllToFirestore: vi.fn(async () => {}),
}));

import '@testing-library/jest-dom/vitest';

// jsdom does not implement matchMedia; theme selection uses it during boot.
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

if (typeof window !== 'undefined' && !window.URL.createObjectURL) {
  window.URL.createObjectURL = () => 'blob:test';
  window.URL.revokeObjectURL = () => undefined;
}
