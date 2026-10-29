import { IdbFileStore } from './idb';
import { MemoryFileStore } from './memory';
import { OpfsFileStore } from './opfs';
import { TauriFileStore } from './tauri';
import type { FileStore } from './types';

export type { FileStore } from './types';
export { IdbFileStore } from './idb';
export { MemoryFileStore } from './memory';
export { StorageError } from './types';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isOpfsWritableSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (!('storage' in navigator) || typeof navigator.storage?.getDirectory !== 'function') {
    return false;
  }
  if (
    typeof FileSystemFileHandle === 'undefined' ||
    !('createWritable' in FileSystemFileHandle.prototype)
  ) {
    return false;
  }
  return true;
}

let instance: FileStore | null = null;

export function getFileStore(): FileStore {
  if (instance) return instance;
  if (isTauri()) {
    instance = new TauriFileStore();
  } else if (isOpfsWritableSupported()) {
    instance = new OpfsFileStore();
  } else {
    instance = new IdbFileStore();
  }
  return instance;
}

/** Test seam. */
export function setFileStore(store: FileStore | null): void {
  instance = store;
}

export function createMemoryStore(): FileStore {
  return new MemoryFileStore();
}
