import { nowIso } from '@/lib/date';
import { uuid } from '@/lib/id';
import type { FileStore } from '@/services/storage';
import {
  DRIVE_FOLDERS,
  DriveError,
  type DriveFileContent,
  type DriveFileMeta,
  type DrivePort,
  type DriveStructure,
  type DriveUploadResult,
} from './types';

interface StoredDriveFile {
  id: string;
  name: string;
  folderKey: string;
  modifiedTime: string;
  version: number;
  content: string;
}

/**
 * A local stand-in for Google Drive.
 *
 * Used in two places:
 *  - evaluation mode, so the real sync engine can be exercised without Google
 *    credentials (clearly labelled in the UI as a simulated drive)
 *  - automated tests, where it makes conflict and retry scenarios repeatable
 *
 * It deliberately has the same non-transactional semantics as Drive: writes
 * are whole-file replaces with no cross-file atomicity.
 */
export class LocalDriveClient implements DrivePort {
  readonly kind = 'local' as const;
  private folders = new Map<string, string>();
  private rootId: string;

  constructor(
    private readonly store: FileStore,
    private readonly latencyMs = 0,
  ) {
    this.rootId = 'local-root';
  }

  private async delay(): Promise<void> {
    if (this.latencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
    }
  }

  private filePath(id: string): string {
    return `drive/files/${id}.json`;
  }

  async ensureStructure(): Promise<DriveStructure> {
    this.folders.set('', this.rootId);
    for (const key of DRIVE_FOLDERS) {
      await this.ensureFolder(key);
    }
    return {
      rootFolderId: this.rootId,
      folders: Object.fromEntries(this.folders),
      driveType: 'MY_DRIVE',
    };
  }

  async ensureFolder(key: string): Promise<string> {
    if (!key) return this.rootId;
    if (key.includes('/')) {
      const [head, ...rest] = key.split('/');
      await this.ensureFolder(head!);
      const childKey = `${head}/${rest.join('/')}`;
      if (!this.folders.has(childKey)) this.folders.set(childKey, `local-folder-${childKey}`);
      return this.folders.get(childKey)!;
    }
    if (!this.folders.has(key)) this.folders.set(key, `local-folder-${key}`);
    return this.folders.get(key)!;
  }

  private async loadAll(): Promise<StoredDriveFile[]> {
    const files = await this.store.list('drive/files');
    const out: StoredDriveFile[] = [];
    for (const file of files) {
      const raw = await this.store.readText(file);
      if (!raw) continue;
      try {
        out.push(JSON.parse(raw) as StoredDriveFile);
      } catch {
        // Ignore corrupt test-drive entries.
      }
    }
    return out;
  }

  async listFiles(folderKey: string, modifiedSince?: string | null): Promise<DriveFileMeta[]> {
    await this.delay();
    const all = await this.loadAll();
    return all
      .filter((file) => file.folderKey === folderKey)
      .filter((file) => !modifiedSince || file.modifiedTime > modifiedSince)
      .map((file) => ({
        id: file.id,
        name: file.name,
        parentId: `local-folder-${folderKey}`,
        modifiedTime: file.modifiedTime,
        version: file.version,
        size: file.content.length,
      }))
      .sort((a, b) => a.modifiedTime.localeCompare(b.modifiedTime));
  }

  async download(fileId: string): Promise<DriveFileContent | null> {
    await this.delay();
    const raw = await this.store.readText(this.filePath(fileId));
    if (!raw) return null;
    const file = JSON.parse(raw) as StoredDriveFile;
    return {
      meta: {
        id: file.id,
        name: file.name,
        parentId: `local-folder-${file.folderKey}`,
        modifiedTime: file.modifiedTime,
        version: file.version,
        size: file.content.length,
      },
      content: file.content,
    };
  }

  async upload(options: {
    folderKey: string;
    fileName: string;
    content: string;
    existingFileId?: string | null;
  }): Promise<DriveUploadResult> {
    await this.delay();
    if (options.existingFileId) return this.update(options.existingFileId, options.content);
    const id = `local-${uuid()}`;
    const file: StoredDriveFile = {
      id,
      name: options.fileName,
      folderKey: options.folderKey,
      modifiedTime: nowIso(),
      version: 1,
      content: options.content,
    };
    await this.store.writeText(this.filePath(id), JSON.stringify(file));
    return { id, modifiedTime: file.modifiedTime, version: 1 };
  }

  async uploadBinary(options: {
    folderKey: string;
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
  }): Promise<DriveUploadResult> {
    await this.delay();
    const id = `local-${uuid()}`;
    const file: StoredDriveFile = {
      id,
      name: options.fileName,
      folderKey: options.folderKey,
      modifiedTime: nowIso(),
      version: 1,
      content: `[binary ${options.bytes.byteLength} bytes]`,
    };
    await this.store.writeText(this.filePath(id), JSON.stringify(file));
    return { id, modifiedTime: file.modifiedTime, version: 1 };
  }

  async update(fileId: string, content: string, etag?: string): Promise<DriveUploadResult> {
    await this.delay();
    const raw = await this.store.readText(this.filePath(fileId));
    if (!raw) throw new DriveError('File not found in simulated drive', 404, false);
    const file = JSON.parse(raw) as StoredDriveFile;
    if (etag && String(file.version) !== etag) {
      throw new DriveError('Precondition failed: remote file changed', 412, false);
    }
    const next: StoredDriveFile = {
      ...file,
      content,
      version: file.version + 1,
      modifiedTime: nowIso(),
    };
    await this.store.writeText(this.filePath(fileId), JSON.stringify(next));
    return {
      id: fileId,
      modifiedTime: next.modifiedTime,
      version: next.version,
      etag: String(next.version),
    };
  }

  async remove(fileId: string): Promise<void> {
    await this.delay();
    await this.store.remove(this.filePath(fileId));
  }

  async quota(): Promise<{ used: number; limit: number } | null> {
    const usage = await this.store.usage();
    return usage ? { used: usage.used, limit: usage.quota } : null;
  }

  /** Test helper: directly read a record file from the simulated drive. */
  async readByName(folderKey: string, fileName: string): Promise<string | null> {
    const all = await this.loadAll();
    const found = all.find((file) => file.folderKey === folderKey && file.name === fileName);
    return found?.content ?? null;
  }

  /** Test helper: all file names in a folder. */
  async names(folderKey: string): Promise<string[]> {
    const all = await this.loadAll();
    return all.filter((file) => file.folderKey === folderKey).map((file) => file.name).sort();
  }
}
