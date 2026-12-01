import { uuid } from '@/lib/id';
import { sha256Hex } from '@/services/crypto/crypto';
import { openBytes, sealBytes } from '@/services/crypto/vault';
import { getDbOrNull } from '@/services/runtime';
import { ALLOWED_DOCUMENT_TYPES, FILE_SIZE_LIMIT } from '@/lib/constants';
import type { FileRecord } from '@/types/domain';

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
  const id = uuid();
  const path = `cache/files/${id}.enc`;
  const store = db.getStore();
  await store.writeText(path, await sealBytes(cacheAad(id), bytes));
  try {
    return await db.repos.files.create({
      fileName: options.file.name,
      mimeType: options.file.type,
      size: options.file.size,
      sha256: hash,
      driveFileId: null,
      driveFolderPath: '',
      localCacheKey: path,
      ownerType: options.ownerType,
      ownerId: options.ownerId,
      status: 'LOCAL',
      restricted: options.restricted ?? false,
      uploadedBy: db.actor?.id ?? null,
      uploadedAt: null,
      failureReason: '',
    }, { id });
  } catch (error) {
    await store.remove(path).catch(() => undefined);
    throw error;
  }
}

export async function readFileBytes(record: FileRecord): Promise<Uint8Array | null> {
  const db = getDbOrNull();
  if (!db || !record.localCacheKey) return null;
  return openBytes(cacheAad(record.id), await db.getStore().readText(record.localCacheKey));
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
  await db.repos.files.remove(record.id);
  if (record.localCacheKey) {
    await db.getStore().remove(record.localCacheKey).catch(() => undefined);
  }
}
