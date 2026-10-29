import { safeFileName } from '@/lib/utils';
import { sha256Hex } from '@/services/crypto/crypto';
import { openBytes, sealBytes } from '@/services/crypto/vault';
import { GoogleDriveClient } from '@/services/google-drive/google-client';
import { getDbOrNull, getDrive, getStore } from '@/services/runtime';
import { ALLOWED_DOCUMENT_TYPES, FILE_SIZE_LIMIT } from '@/lib/constants';
import type { FileRecord } from '@/types/domain';

/**
 * Files are validated, cached locally (for offline preview), then uploaded to
 * Google Drive when a connection exists. Drive file IDs are recorded; no public
 * sharing or "anyone with the link" permission is ever created.
 */

export class FileValidationError extends Error {
  constructor(message: string, readonly kind: 'type' | 'size' | 'name') {
    super(message);
    this.name = 'FileValidationError';
  }
}

export function validateFile(file: File): void {
  if (file.size > FILE_SIZE_LIMIT) {
    throw new FileValidationError('The file is larger than 25 MB.', 'size');
  }
  if (file.size === 0) throw new FileValidationError('The file is empty.', 'size');
  if (!ALLOWED_DOCUMENT_TYPES.includes(file.type)) {
    throw new FileValidationError('Only JPG, PNG, WebP images and PDF documents are allowed.', 'type');
  }
  if (!file.name || file.name.length > 200) {
    throw new FileValidationError('The file name is not valid.', 'name');
  }
}

function cachePath(recordId: string, fileName: string): string {
  return `cache/files/${recordId}-${safeFileName(fileName)}.enc`;
}

function cacheAad(recordId: string): string {
  return `attachment-cache:${recordId}`;
}

export async function uploadFile(options: {
  file: File;
  ownerType: string;
  ownerId: string;
  restricted?: boolean;
}): Promise<FileRecord> {
  const db = getDbOrNull();
  if (!db) throw new Error('Workspace is locked.');
  validateFile(options.file);
  const bytes = new Uint8Array(await options.file.arrayBuffer());
  const hash = await sha256Hex(bytes);
  const folder = options.restricted ? 'attachments/restricted-reports' : 'attachments';
  const record = await db.repos.files.create({
    fileName: options.file.name,
    mimeType: options.file.type,
    size: options.file.size,
    sha256: hash,
    driveFileId: null,
    driveFolderPath: folder,
    localCacheKey: null,
    ownerType: options.ownerType,
    ownerId: options.ownerId,
    status: 'LOCAL',
    restricted: options.restricted ?? false,
    uploadedBy: db.actor?.id ?? null,
    uploadedAt: null,
    failureReason: '',
  });
  const path = cachePath(record.id, options.file.name);
  await getStore().writeText(path, await sealBytes(cacheAad(record.id), bytes));
  let updated = await db.repos.files.update(record.id, { localCacheKey: path, status: 'QUEUED' });
  const drive = getDrive();
  if (drive instanceof GoogleDriveClient) {
    try {
      const uploaded = await drive.uploadBinary({
        fileName: `${record.id}-${safeFileName(options.file.name)}`,
        mimeType: options.file.type,
        bytes,
        folderKey: folder,
      });
      updated = await db.repos.files.update(record.id, {
        driveFileId: uploaded.id,
        status: 'UPLOADED',
        uploadedAt: new Date().toISOString(),
        uploadedBy: db.actor?.id ?? null,
      });
    } catch (error) {
      updated = await db.repos.files.update(record.id, {
        status: 'FAILED',
        failureReason: error instanceof Error ? error.message.slice(0, 500) : 'Upload failed',
      });
    }
  }
  return updated;
}

export async function readFileBytes(record: FileRecord): Promise<Uint8Array | null> {
  if (record.localCacheKey) {
    const cached = await openBytes(cacheAad(record.id), await getStore().readText(record.localCacheKey));
    if (cached) return cached;
  }
  const drive = getDrive();
  if (drive instanceof GoogleDriveClient && record.driveFileId) {
    try {
      const bytes = await drive.downloadBinary(record.driveFileId);
      if (record.localCacheKey) {
        await getStore().writeText(record.localCacheKey, await sealBytes(cacheAad(record.id), bytes));
      }
      return bytes;
    } catch {
      return null;
    }
  }
  return null;
}

export async function fileObjectUrl(record: FileRecord): Promise<string | null> {
  const bytes = await readFileBytes(record);
  if (!bytes) return null;
  const copy = new Uint8Array(bytes);
  return URL.createObjectURL(new Blob([copy], { type: record.mimeType }));
}

export async function deleteFile(record: FileRecord): Promise<void> {
  const db = getDbOrNull();
  if (!db) return;
  if (record.localCacheKey) {
    await getStore().remove(record.localCacheKey).catch(() => undefined);
  }
  await db.repos.files.remove(record.id);
}
