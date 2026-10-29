import { base64UrlDecode, base64UrlEncode } from '@/lib/id';

/**
 * Crypto primitives (WebCrypto).
 *
 * - Record payloads: AES-256-GCM, random 96-bit IV per write, AAD binds the
 *   ciphertext to its collection and record id (prevents swapping files).
 * - Data key at rest: wrapped with a PBKDF2-SHA256 derived key
 *   (310,000 iterations, 128-bit random salt).
 */

export const KDF_ITERATIONS = 310_000;
export const KEY_BYTES = 32;
export const IV_BYTES = 12;
const SALT_BYTES = 16;

export function subtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error('WebCrypto is unavailable in this environment.');
  }
  return globalThis.crypto.subtle;
}

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function toBase64(bytes: Uint8Array): string {
  return base64UrlEncode(bytes);
}

export function fromBase64(value: string): Uint8Array {
  return base64UrlDecode(value);
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await subtle().digest('SHA-256', data as unknown as BufferSource);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function deriveKek(
  passphrase: string,
  salt: Uint8Array,
  iterations = KDF_ITERATIONS,
): Promise<CryptoKey> {
  const baseKey = await subtle().importKey(
    'raw',
    new TextEncoder().encode(passphrase.normalize('NFKC')) as unknown as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle().deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function importAesKey(raw: Uint8Array): Promise<CryptoKey> {
  if (raw.byteLength !== KEY_BYTES) throw new Error('Invalid AES key length');
  return subtle().importKey('raw', raw as unknown as BufferSource, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export interface CipherPacket {
  iv: string;
  data: string;
}

export async function encryptBytes(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad: string,
): Promise<CipherPacket> {
  const iv = randomBytes(IV_BYTES);
  const ciphertext = await subtle().encrypt(
    {
      name: 'AES-GCM',
      iv: iv as unknown as BufferSource,
      additionalData: new TextEncoder().encode(aad) as unknown as BufferSource,
      tagLength: 128,
    },
    key,
    plaintext as unknown as BufferSource,
  );
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(ciphertext)) };
}

export async function decryptBytes(
  key: CryptoKey,
  packet: CipherPacket,
  aad: string,
): Promise<Uint8Array> {
  try {
    const plaintext = await subtle().decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(packet.iv) as unknown as BufferSource,
        additionalData: new TextEncoder().encode(aad) as unknown as BufferSource,
        tagLength: 128,
      },
      key,
      fromBase64(packet.data) as unknown as BufferSource,
    );
    return new Uint8Array(plaintext);
  } catch {
    throw new Error('Unable to decrypt data: wrong key or corrupted file.');
  }
}

export function createSalt(): Uint8Array {
  return randomBytes(SALT_BYTES);
}

/** Best-effort constant-time comparison for small tokens. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
