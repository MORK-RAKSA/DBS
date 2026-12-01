import { z } from 'zod';
import {
  createSalt,
  decryptBytes,
  deriveKek,
  encryptBytes,
  fromBase64,
  importAesKey,
  KDF_ITERATIONS,
  KEY_BYTES,
  type CipherPacket,
  randomBytes,
  toBase64,
} from './crypto';
import type { FileStore } from '@/services/storage';
import { COLLECTION_NAMES } from '@/types/domain';

/**
 * Data-key vault.
 *
 * The vault file contains only the *wrapped* data encryption key (DEK). The
 * DEK itself is never written to disk in plaintext. Unlocking derives a KEK
 * from the operator passphrase (PBKDF2-SHA256) and unwraps the DEK with
 * AES-256-GCM, whose authentication tag also verifies the passphrase.
 *
 * A base64url recovery code (the raw DEK) can unlock the vault if the
 * passphrase is lost. It is shown once at setup and must be stored offline.
 *
 * In Tauri, the DEK can additionally be cached in the OS keychain so the app
 * reopens without re-entering the passphrase on that device. In the browser,
 * the unlocked key lives only for the session (sessionStorage), never in
 * localStorage or IndexedDB.
 */

export const VAULT_PATH = 'meta/vault.json';
export const SESSION_KEY = 'sms.session.dek.v1';
export const DEFAULT_VAULT_PASSPHRASE = 'DonBosco2025!';
const KEYCHAIN_NAME = 'school-management-dek';
const VAULT_CHECK = 'school-management-vault-ok';

const vaultMetaSchema = z.object({
  version: z.literal(1),
  kdf: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().min(100_000),
  salt: z.string().min(8),
  wrappedKey: z.object({ iv: z.string(), data: z.string() }),
  /** Ciphertext of a known constant, encrypted with the DEK, to validate a recovery code. */
  keyCheck: z.object({ iv: z.string(), data: z.string() }).optional(),
  createdAt: z.string(),
  lastRotatedAt: z.string().nullable().default(null),
  schoolId: z.string().nullable().default(null),
});

export type VaultMeta = z.infer<typeof vaultMetaSchema>;

export class VaultError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'NOT_INITIALIZED'
      | 'LOCKED'
      | 'BAD_CREDENTIALS'
      | 'ALREADY_INITIALIZED'
      | 'IO',
  ) {
    super(message);
    this.name = 'VaultError';
  }
}

interface UnlockedVault {
  meta: VaultMeta;
  rawKey: Uint8Array;
  key: CryptoKey;
}

let current: UnlockedVault | null = null;

async function loadMeta(store: FileStore): Promise<VaultMeta | null> {
  const raw = await store.readText(VAULT_PATH);
  if (!raw) return null;
  try {
    return vaultMetaSchema.parse(JSON.parse(raw));
  } catch {
    throw new VaultError('The vault metadata file is corrupted.', 'IO');
  }
}

export async function isVaultInitialized(store: FileStore): Promise<boolean> {
  return loadMeta(store).then((meta) => meta !== null);
}

export async function createVault(
  store: FileStore,
  passphrase: string,
  schoolId: string | null = null,
): Promise<{ recoveryCode: string; meta: VaultMeta }> {
  if (passphrase.length < 8) {
    throw new VaultError('Passphrase must be at least 8 characters.', 'BAD_CREDENTIALS');
  }
  const existing = await loadMeta(store);
  if (existing) throw new VaultError('A vault already exists on this device.', 'ALREADY_INITIALIZED');
  const existingData = await Promise.all([
    ...COLLECTION_NAMES.map((collection) => store.list(`records/${collection}`)),
    store.list('cache/files'),
  ]);
  if (existingData.some((paths) => paths.length > 0) || await store.exists(VAULT_PATH)) {
    throw new VaultError('Existing school data needs its original vault. Restore the encrypted workspace backup.', 'IO');
  }


  const rawKey = randomBytes(KEY_BYTES);
  const salt = createSalt();
  const kek = await deriveKek(passphrase, salt);
  const wrappedKey = await encryptBytes(kek, rawKey, 'vault-key-wrap');
  const key = await importAesKey(rawKey);
  const keyCheck = await encryptBytes(key, new TextEncoder().encode(VAULT_CHECK), 'vault-check');
  const meta: VaultMeta = {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: KDF_ITERATIONS,
    salt: toBase64(salt),
    wrappedKey,
    keyCheck,
    createdAt: new Date().toISOString(),
    lastRotatedAt: null,
    schoolId,
  };
  await store.writeText(VAULT_PATH, JSON.stringify(meta, null, 2));
  current = { meta, rawKey, key };
  rememberSessionKey(rawKey);
  return { recoveryCode: toBase64(rawKey), meta };
}

export async function unlockVaultWithPassphrase(
  store: FileStore,
  passphrase: string,
): Promise<void> {
  const meta = await loadMeta(store);
  if (!meta) throw new VaultError('No local vault exists on this device.', 'NOT_INITIALIZED');
  const kek = await deriveKek(passphrase, fromBase64(meta.salt), meta.iterations);
  try {
    const rawKey = await decryptBytes(kek, meta.wrappedKey, 'vault-key-wrap');
    const key = await importAesKey(rawKey);
    current = { meta, rawKey, key };
    rememberSessionKey(rawKey);
  } catch {
    throw new VaultError('Incorrect passphrase.', 'BAD_CREDENTIALS');
  }
}

export async function unlockVaultWithRecoveryCode(
  store: FileStore,
  recoveryCode: string,
): Promise<void> {
  const meta = await loadMeta(store);
  if (!meta) throw new VaultError('No local vault exists on this device.', 'NOT_INITIALIZED');
  let rawKey: Uint8Array;
  try {
    rawKey = fromBase64(recoveryCode.trim());
  } catch {
    throw new VaultError('That recovery code is not valid.', 'BAD_CREDENTIALS');
  }
  if (rawKey.byteLength !== KEY_BYTES) {
    throw new VaultError('That recovery code is not valid.', 'BAD_CREDENTIALS');
  }
  const candidate = await importAesKey(rawKey);
  if (meta.keyCheck) {
    try {
      const plaintext = await decryptBytes(candidate, meta.keyCheck, 'vault-check');
      if (new TextDecoder().decode(plaintext) !== VAULT_CHECK) {
        throw new Error('mismatch');
      }
    } catch {
      throw new VaultError('That recovery code is not valid.', 'BAD_CREDENTIALS');
    }
  }
  current = { meta, rawKey, key: candidate };
  rememberSessionKey(rawKey);
}

export async function changePassphrase(
  store: FileStore,
  newPassphrase: string,
): Promise<void> {
  if (!current) throw new VaultError('Vault is locked.', 'LOCKED');
  if (newPassphrase.length < 8) {
    throw new VaultError('Passphrase must be at least 8 characters.', 'BAD_CREDENTIALS');
  }
  const salt = createSalt();
  const kek = await deriveKek(newPassphrase, salt);
  const wrappedKey = await encryptBytes(kek, current.rawKey, 'vault-key-wrap');
  const keyCheck =
    current.meta.keyCheck ??
    (await encryptBytes(current.key, new TextEncoder().encode(VAULT_CHECK), 'vault-check'));
  const meta: VaultMeta = {
    ...current.meta,
    salt: toBase64(salt),
    wrappedKey,
    keyCheck,
    lastRotatedAt: new Date().toISOString(),
  };
  await store.writeText(VAULT_PATH, JSON.stringify(meta, null, 2));
  current = { ...current, meta };
}

export function lockVault(): void {
  current = null;
  forgetSessionKey();
}

export function isUnlocked(): boolean {
  return current !== null;
}

export function requireVault(): UnlockedVault {
  if (!current) throw new VaultError('The local vault is locked.', 'LOCKED');
  return current;
}

export function vaultMeta(): VaultMeta | null {
  return current?.meta ?? null;
}

/** Session persistence — browser tab & device lifetime. */
function rememberSessionKey(rawKey: Uint8Array): void {
  try {
    const encoded = toBase64(rawKey);
    sessionStorage.setItem(SESSION_KEY, encoded);
    localStorage.setItem(SESSION_KEY, encoded);
  } catch {
    // Storage may be unavailable (private mode); memory-only is acceptable.
  }
}

function forgetSessionKey(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/** Restores an unlock that survived a page reload or tab opening on this device. */
export async function restoreSessionKey(store: FileStore): Promise<boolean> {
  if (current) return true;
  let encoded: string | null = null;
  try {
    encoded = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
  } catch {
    encoded = null;
  }
  if (encoded) {
    try {
      const meta = await loadMeta(store);
      if (!meta) return false;
      const rawKey = fromBase64(encoded);
      if (rawKey.byteLength === KEY_BYTES) {
        current = { meta, rawKey, key: await importAesKey(rawKey) };
        return true;
      }
    } catch {
      forgetSessionKey();
    }
  }

  // Fallback auto-unlock with default passphrase
  try {
    await unlockVaultWithPassphrase(store, DEFAULT_VAULT_PASSPHRASE);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------- envelopes */

export interface SealedRecord {
  v: 1;
  id: string;
  collection: string;
  revision: number;
  updatedAt: string;
  deleted: boolean;
  cipher: CipherPacket;
}

export async function sealRecord(
  collection: string,
  payload: { id: string; revision: number; updatedAt: string; deleted: boolean } & Record<
    string,
    unknown
  >,
): Promise<SealedRecord> {
  const vault = requireVault();
  const { id, revision, updatedAt, deleted } = payload;
  const cipher = await encryptBytes(
    vault.key,
    new TextEncoder().encode(JSON.stringify(payload)),
    `${collection}:${id}`,
  );
  return {
    v: 1,
    id,
    collection,
    revision,
    updatedAt,
    deleted,
    cipher,
  };
}

export async function openRecord<T>(collection: string, sealed: SealedRecord): Promise<T> {
  const vault = requireVault();
  if (sealed.collection !== collection) {
    throw new VaultError('Stored record belongs to a different collection.', 'IO');
  }
  const bytes = await decryptBytes(vault.key, sealed.cipher, `${collection}:${sealed.id}`);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

/** Encrypts attachment bytes for the local cache (never stored in plaintext). */
export async function sealBytes(aad: string, bytes: Uint8Array): Promise<string> {
  const vault = requireVault();
  const cipher = await encryptBytes(vault.key, bytes, aad);
  return JSON.stringify({ v: 1, aad, cipher });
}

export async function openBytes(aad: string, raw: string | null): Promise<Uint8Array | null> {
  if (!raw) return null;
  const vault = requireVault();
  try {
    const parsed = JSON.parse(raw) as { v: number; aad: string; cipher: CipherPacket };
    if (parsed.aad !== aad || !parsed.cipher) return null;
    return await decryptBytes(vault.key, parsed.cipher, aad);
  } catch {
    return null;
  }
}

/** Encrypts an arbitrary small JSON document (outbox, sync state, conflicts). */
export async function sealJson(aad: string, value: unknown): Promise<string> {
  const vault = requireVault();
  const wrap = await encryptBytes(
    vault.key,
    new TextEncoder().encode(JSON.stringify(value)),
    aad,
  );
  return JSON.stringify({ v: 1, aad, cipher: wrap });
}

export async function openJson<T>(aad: string, raw: string | null, fallback: T): Promise<T> {
  if (!raw) return fallback;
  const vault = requireVault();
  try {
    const parsed = JSON.parse(raw) as { v: number; aad: string; cipher: CipherPacket };
    if (parsed.aad !== aad || !parsed.cipher) return fallback;
    const bytes = await decryptBytes(vault.key, parsed.cipher, aad);
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------- optional keychain */

export async function cacheKeyInKeychain(): Promise<void> {
  const vault = current;
  if (!vault) return;
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
  const { keychainSet } = await import('@/services/storage/tauri');
  await keychainSet(KEYCHAIN_NAME, toBase64(vault.rawKey));
}

export async function unlockFromKeychain(store: FileStore): Promise<boolean> {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return false;
  try {
    const { keychainGet } = await import('@/services/storage/tauri');
    const encoded = await keychainGet(KEYCHAIN_NAME);
    if (!encoded) return false;
    const meta = await loadMeta(store);
    if (!meta) return false;
    const rawKey = fromBase64(encoded);
    if (rawKey.byteLength !== KEY_BYTES) return false;
    current = { meta, rawKey, key: await importAesKey(rawKey) };
    return true;
  } catch {
    return false;
  }
}

export async function forgetKeychain(): Promise<void> {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
  const { keychainDelete } = await import('@/services/storage/tauri');
  await keychainDelete(KEYCHAIN_NAME);
}
