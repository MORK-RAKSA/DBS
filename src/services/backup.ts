import { z } from 'zod';
import type { FileStore } from '@/services/storage';
import { assertSafePath } from '@/services/storage/types';
import { COLLECTION_NAMES } from '@/types/domain';

/**
 * Local backup/restore.
 *
 * A backup is a single JSON archive of the *already encrypted* workspace
 * files. Restoring it does not bypass encryption: the operator still needs the
 * passphrase (or recovery code) that protected the vault inside the archive.
 * The archive therefore contains no plaintext student data, but it must still
 * be handled as sensitive because it is a full copy of the school workspace.
 */

const ARCHIVE_VERSION = 1;
const MAX_FILES = 200_000;

const archiveSchema = z.object({
  format: z.literal('sms-local-backup'),
  version: z.literal(ARCHIVE_VERSION),
  createdAt: z.string(),
  appVersion: z.string(),
  deviceId: z.string(),
  files: z.array(
    z.object({
      path: z.string().min(1).max(240),
      encoding: z.literal('base64'),
      data: z.string(),
    }),
  ),
});

export type BackupArchive = z.infer<typeof archiveSchema>;

async function collectPaths(store: FileStore): Promise<string[]> {
  const paths = new Set<string>();
  const add = (list: string[]) => list.forEach((path) => paths.add(path));

  add(await store.list('meta'));
  add(await store.list('cache/files'));
  for (const collection of COLLECTION_NAMES) {
    add(await store.list(`records/${collection}`));
    add(await store.list(`meta/base/${collection}`));
  }
  return [...paths].sort();
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export interface BackupResult {
  fileName: string;
  bytes: number;
  fileCount: number;
}

export async function createBackup(
  store: FileStore,
  options: { appVersion: string; deviceId: string },
): Promise<{ archive: BackupArchive; blob: Blob; result: BackupResult }> {
  const paths = await collectPaths(store);
  const files: BackupArchive['files'] = [];
  for (const path of paths) {
    const bytes = await store.readBinary(path);
    if (!bytes) continue;
    files.push({ path, encoding: 'base64', data: toBase64(bytes) });
  }
  if (files.length === 0) throw new Error('The local workspace is empty; nothing to back up.');
  if (files.length > MAX_FILES) throw new Error('The workspace contains too many files to back up.');

  const archive: BackupArchive = {
    format: 'sms-local-backup',
    version: ARCHIVE_VERSION,
    createdAt: new Date().toISOString(),
    appVersion: options.appVersion,
    deviceId: options.deviceId,
    files,
  };
  const serialized = JSON.stringify(archive);
  const blob = new Blob([serialized], { type: 'application/json' });
  const stamp = archive.createdAt.slice(0, 19).replace(/[:T]/g, '-');
  return {
    archive,
    blob,
    result: {
      fileName: `sms-backup-${stamp}.smsbackup`,
      bytes: blob.size,
      fileCount: files.length,
    },
  };
}

export function parseBackup(raw: string): BackupArchive {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('That file is not a valid backup archive.');
  }
  const result = archiveSchema.safeParse(parsed);
  if (!result.success) throw new Error('That file is not a valid school backup archive.');
  return result.data;
}

export async function restoreBackup(store: FileStore, archive: BackupArchive): Promise<number> {
  if (archive.files.length > MAX_FILES) throw new Error('That backup contains too many files.');
  // Validate all paths before writing anything.
  const entries = archive.files.map((file) => ({
    path: assertSafePath(file.path),
    bytes: fromBase64(file.data),
  }));
  if (entries.length === 0) throw new Error('That backup archive is empty.');

  let written = 0;
  for (const entry of entries) {
    await store.writeBinary(entry.path, entry.bytes);
    written += 1;
  }
  return written;
}

export function downloadBackup(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function uploadBackupToDrive(
  store: FileStore,
  options: { appVersion: string; deviceId: string },
): Promise<{ fileName: string; bytes: number }> {
  const { getDrive } = await import('@/services/runtime');
  const drive = getDrive();
  if (!drive) throw new Error('Google Drive is not connected.');
  const { blob, result } = await createBackup(store, options);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const fileName = `${result.fileName.replace(/\.smsbackup$/, '')}.db.enc`;
  await drive.uploadBinary({
    folderKey: 'backups',
    fileName,
    mimeType: 'application/octet-stream',
    bytes,
  });
  return { fileName, bytes: bytes.byteLength };
}
