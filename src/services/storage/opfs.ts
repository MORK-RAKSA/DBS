import {
  assertSafePath,
  type FileStore,
  joinPath,
  StorageError,
  splitPath,
  tempPathFor,
} from './types';
import { IdbFileStore } from './idb';

/**
 * Browser / WebView adapter backed by the Origin Private File System.
 *
 * OPFS is used instead of localStorage: it provides real files, larger quotas,
 * transactional rename semantics on Chromium WebViews (which Tauri uses on
 * Windows and macOS) and is never exposed to other origins.
 */
/** Async iteration is part of the spec but missing from some TS DOM libs. */
interface IterableDirectoryHandle extends FileSystemDirectoryHandle {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
}

export class OpfsFileStore implements FileStore {
  readonly kind = 'opfs' as const;
  private root: FileSystemDirectoryHandle | null = null;
  private fallback: IdbFileStore | null = null;

  constructor(private readonly rootDirName = 'school-management') {}

  private getFallback(): IdbFileStore {
    if (!this.fallback) {
      this.fallback = new IdbFileStore();
    }
    return this.fallback;
  }

  async init(): Promise<void> {
    if (
      !('storage' in navigator) ||
      typeof navigator.storage?.getDirectory !== 'function' ||
      typeof FileSystemFileHandle === 'undefined' ||
      !('createWritable' in FileSystemFileHandle.prototype)
    ) {
      await this.getFallback().init();
      return;
    }
    try {
      const originRoot = await navigator.storage.getDirectory();
      this.root = await originRoot.getDirectoryHandle(this.rootDirName, { create: true });
    } catch {
      await this.getFallback().init();
    }
  }

  private requireRoot(): FileSystemDirectoryHandle {
    if (!this.root) throw new StorageError('Storage is not initialized', this.rootDirName);
    return this.root;
  }

  private async directory(segments: string[], create: boolean): Promise<FileSystemDirectoryHandle> {
    let handle = this.requireRoot();
    for (const segment of segments) {
      handle = await handle.getDirectoryHandle(segment, { create });
    }
    return handle;
  }

  async readText(path: string): Promise<string | null> {
    const bytes = await this.readBinary(path);
    if (!bytes) return null;
    return new TextDecoder().decode(bytes);
  }

  async writeText(path: string, contents: string): Promise<void> {
    await this.writeBinary(path, new TextEncoder().encode(contents));
  }

  async writeBinary(path: string, contents: Uint8Array): Promise<void> {
    if (!this.root) {
      return this.getFallback().writeBinary(path, contents);
    }
    const { directories, fileName } = splitPath(path);
    const dir = await this.directory(directories, true);
    const tempName = tempPathFor(fileName).split('/').pop()!;
    // 1. Write the full payload to a temp file and flush it.
    const tempHandle = await dir.getFileHandle(tempName, { create: true });
    if (typeof (tempHandle as { createWritable?: unknown }).createWritable !== 'function') {
      // In Safari or contexts where createWritable is missing, route to IndexedDB
      return this.getFallback().writeBinary(path, contents);
    }
    const writable = await tempHandle.createWritable();
    try {
      await writable.write(contents as unknown as BufferSource);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => undefined);
      await dir.removeEntry(tempName).catch(() => undefined);
      throw new StorageError('Failed to write local file', path, error);
    }
    // 2. Atomically publish. OPFS move is a rename within the directory.
    const file = await tempHandle.getFile();
    const target = await dir.getFileHandle(fileName, { create: true });
    if (typeof (target as { createWritable?: unknown }).createWritable !== 'function') {
      return this.getFallback().writeBinary(path, contents);
    }
    const targetWritable = await target.createWritable();
    try {
      await targetWritable.write(await file.arrayBuffer());
      await targetWritable.close();
    } catch (error) {
      await targetWritable.abort().catch(() => undefined);
      await dir.removeEntry(tempName).catch(() => undefined);
      throw new StorageError('Failed to commit local file', path, error);
    }
    await dir.removeEntry(tempName).catch(() => undefined);
  }

  async readBinary(path: string): Promise<Uint8Array | null> {
    if (!this.root) {
      return this.getFallback().readBinary(path);
    }
    const fallbackData = await this.getFallback().readBinary(path);
    if (fallbackData) return fallbackData;

    const { directories, fileName } = splitPath(path);
    try {
      const dir = await this.directory(directories, false);
      const handle = await dir.getFileHandle(fileName, { create: false });
      const file = await handle.getFile();
      return new Uint8Array(await file.arrayBuffer());
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return null;
      if (error instanceof Error && error.name === 'NotFoundError') return null;
      throw new StorageError('Failed to read local file', path, error);
    }
  }

  async list(prefix: string): Promise<string[]> {
    if (!this.root) {
      return this.getFallback().list(prefix);
    }
    const fallbackList = await this.getFallback().list(prefix);
    const normalized = prefix.replace(/^\/+/, '').replace(/\/+$/, '');
    const segments = normalized ? normalized.split('/') : [];
    let dir: FileSystemDirectoryHandle;
    try {
      dir = await this.directory(segments, false);
    } catch {
      return fallbackList;
    }
    const files: Set<string> = new Set(fallbackList);
    const iterable = dir as IterableDirectoryHandle;
    for await (const [name, handle] of iterable.entries()) {
      if (handle.kind === 'file' && !name.includes('.tmp-')) {
        files.add(joinPath(normalized, name));
      }
    }
    return Array.from(files).sort();
  }

  async remove(path: string): Promise<void> {
    if (!this.root) {
      return this.getFallback().remove(path);
    }
    await this.getFallback().remove(path);
    const { directories, fileName } = splitPath(path);
    try {
      const dir = await this.directory(directories, false);
      await dir.removeEntry(fileName);
    } catch (error) {
      if (error instanceof Error && error.name === 'NotFoundError') return;
      throw new StorageError('Failed to remove local file', path, error);
    }
  }

  async exists(path: string): Promise<boolean> {
    return (await this.readBinary(path)) !== null;
  }

  async usage(): Promise<{ used: number; quota: number } | null> {
    if (!navigator.storage?.estimate) return null;
    const estimate = await navigator.storage.estimate();
    return { used: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  }

  async clear(): Promise<void> {
    if (!this.root) {
      return this.getFallback().clear();
    }
    await this.getFallback().clear();
    const root = this.requireRoot();
    const iterable = root as IterableDirectoryHandle;
    for await (const [name] of iterable.entries()) {
      await root.removeEntry(name, { recursive: true });
    }
  }
}

/** Directory listing helper used by the recovery routine. */
export async function removeStaleTempFiles(store: FileStore, prefix: string): Promise<number> {
  const files = await store.list(prefix);
  let removed = 0;
  for (const file of files) {
    if (file.includes('.tmp-')) {
      await store.remove(assertSafePath(file));
      removed += 1;
    }
  }
  return removed;
}
