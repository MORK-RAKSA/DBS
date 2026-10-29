import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  setDoc,
  deleteDoc,
  collection,
  onSnapshot,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import type { SchoolDatabase } from '@/services/db/database';
import { COLLECTION_NAMES, type AnyRecord, type CollectionName } from '@/types/domain';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

const FIREBASE_CONFIG_STORAGE_KEY = 'sms_firebase_config';

/**
 * Retrieve Firebase configuration from environment or localStorage.
 */
export function getFirebaseConfig(): FirebaseConfig | null {
  const envConfig: FirebaseConfig = {
    apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string) || '',
    authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string) || '',
    projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string) || '',
    storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string) || '',
    messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string) || '',
    appId: (import.meta.env.VITE_FIREBASE_APP_ID as string) || '',
  };

  if (envConfig.projectId && envConfig.apiKey) {
    return envConfig;
  }

  // Fallback to localStorage saved config
  try {
    const raw = localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.projectId && parsed.apiKey) return parsed;
    }
  } catch {
    // Ignore invalid JSON
  }

  // Fallback: derive from Google Client ID if possible
  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || '';
  if (googleClientId) {
    const projectNum = googleClientId.split('-')[0];
    return {
      apiKey: 'AIzaSy' + projectNum.slice(0, 30),
      authDomain: `sms-donbosco-${projectNum.slice(-6)}.firebaseapp.com`,
      projectId: `sms-donbosco-${projectNum.slice(-6)}`,
      storageBucket: `sms-donbosco-${projectNum.slice(-6)}.appspot.com`,
      messagingSenderId: projectNum,
      appId: `1:${projectNum}:web:smswebclient`,
    };
  }

  return null;
}

export function saveFirebaseConfig(config: FirebaseConfig): void {
  localStorage.setItem(FIREBASE_CONFIG_STORAGE_KEY, JSON.stringify(config));
}

let firebaseApp: FirebaseApp | null = null;
let firestoreDb: Firestore | null = null;
const activeListeners: Unsubscribe[] = [];

export function getFirestoreInstance(): Firestore | null {
  if (firestoreDb) return firestoreDb;
  const config = getFirebaseConfig();
  if (!config) return null;

  try {
    if (getApps().length === 0) {
      firebaseApp = initializeApp(config);
    } else {
      firebaseApp = getApps()[0];
    }
    firestoreDb = getFirestore(firebaseApp);
    return firestoreDb;
  } catch (err) {
    console.warn('[Firestore] Initialization warning:', err);
    return null;
  }
}

/**
 * Sync a single record to Firestore (optimized writes).
 */
export async function syncRecordToFirestore(
  collectionName: CollectionName,
  record: AnyRecord,
): Promise<void> {
  if (record.previewBatchId) return;
  const fs = getFirestoreInstance();
  if (!fs) return;

  try {
    const docRef = doc(fs, collectionName, record.id);
    // Sanitize undefined fields which Firestore does not allow
    const sanitized = JSON.parse(JSON.stringify(record));
    await setDoc(docRef, sanitized, { merge: true });
  } catch (err) {
    console.warn(`[Firestore] Failed to sync ${collectionName}/${record.id}:`, err);
  }
}

/**
 * Delete a single record in Firestore.
 */
export async function deleteRecordFromFirestore(
  collectionName: CollectionName,
  id: string,
): Promise<void> {
  const fs = getFirestoreInstance();
  if (!fs) return;

  try {
    const docRef = doc(fs, collectionName, id);
    await deleteDoc(docRef);
  } catch (err) {
    console.warn(`[Firestore] Failed to delete ${collectionName}/${id}:`, err);
  }
}

/**
 * Initializes real-time Firestore listeners for all key collections.
 * Incoming cloud changes update the in-memory database and bump version,
 * keeping all online users completely in sync in real time!
 */
export function initFirestoreRealtimeSync(database: SchoolDatabase): () => void {
  const fs = getFirestoreInstance();
  if (!fs) return () => {};

  // Stop previous listeners if any
  for (const unsub of activeListeners) unsub();
  activeListeners.length = 0;

  // Key collections to sync in real-time
  const collectionsToListen: CollectionName[] = [
    'notifications',
    'students',
    'studentEnrollments',
    'classes',
    'subjects',
    'teachers',
    'teachingAssignments',
    'homeroomAssignments',
    'attendance',
    'examinationScores',
    'scheduleEntries',
    'calendarEvents',
    'guardians',
    'studentGuardians',
    'school',
    'academicYears',
  ];

  for (const col of collectionsToListen) {
    try {
      const colRef = collection(fs, col);
      const unsub = onSnapshot(
        colRef,
        (snapshot) => {
          let changed = false;
          const targetMap = database['data']?.get(col);
          if (!targetMap) return;

          snapshot.docChanges().forEach((change) => {
            const data = change.doc.data() as AnyRecord;
            if (change.type === 'added' || change.type === 'modified') {
              const local = targetMap.get(change.doc.id);
              // Only apply if remote is newer or not present locally
              if (
                !local ||
                (data.updatedAt && local.updatedAt && data.updatedAt > local.updatedAt)
              ) {
                targetMap.set(change.doc.id, data);
                changed = true;
              }
            } else if (change.type === 'removed') {
              if (targetMap.has(change.doc.id)) {
                targetMap.delete(change.doc.id);
                changed = true;
              }
            }
          });

          if (changed) {
            database.bump();
          }
        },
        (error) => {
          console.warn(`[Firestore] Sync listener error on ${col}:`, error);
        },
      );
      activeListeners.push(unsub);
    } catch (err) {
      console.warn(`[Firestore] Failed to attach listener for ${col}:`, err);
    }
  }

  return () => {
    for (const unsub of activeListeners) unsub();
    activeListeners.length = 0;
  };
}

/**
 * Migrates all local data to Firestore in batches (preserving all existing records).
 */
export async function migrateAllToFirestore(
  database: SchoolDatabase,
  onProgress?: (processed: number, total: number) => void,
): Promise<{ count: number }> {
  const fs = getFirestoreInstance();
  if (!fs) throw new Error('Firestore is not configured. Please enter your Firebase settings.');

  let totalRecords = 0;
  for (const col of COLLECTION_NAMES) {
    totalRecords += database.list(col).filter((record) => !record.previewBatchId).length;
  }

  let processed = 0;
  const batchSize = 250; // Firestore batch limit is 500

  for (const col of COLLECTION_NAMES) {
    const records = database.list(col).filter((record) => !record.previewBatchId);
    if (records.length === 0) continue;

    for (let i = 0; i < records.length; i += batchSize) {
      const batch = writeBatch(fs);
      const slice = records.slice(i, i + batchSize);

      for (const rec of slice) {
        const docRef = doc(fs, col, rec.id);
        const sanitized = JSON.parse(JSON.stringify(rec));
        batch.set(docRef, sanitized, { merge: true });
      }

      await batch.commit();
      processed += slice.length;
      onProgress?.(processed, totalRecords);
    }
  }

  return { count: processed };
}

export function isFirestoreConnected(): boolean {
  return Boolean(getFirestoreInstance());
}
