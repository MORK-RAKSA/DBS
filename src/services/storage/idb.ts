import { assertSafePath, type FileStore, StorageError } from './types';

/**
 * Universal browser storage adapter backed by IndexedDB.
 *
 * Essential for Safari and browsers/environments where OPFS FileSystemFileHandle
 * does not support `.createWritable()` in the window context.
 */
export class IdbFileStore implements FileStore {
  readonly kind = 'idb' as const;
  private db: IDBDatabase | null = null;
  private readonly dbName: string;
  private readonly storeName = 'files';

  constructor(dbName = 'school_management_fs_v1') {
    this.dbName = dbName;
  }

  async init(): Promise<void> {
    if (this.db) return;
    if (typeof indexedDB === 'undefined') {
      throw new StorageError('IndexedDB is not supported on this device.', this.dbName);
    }
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName);
        }
      };
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };
      request.onerror = () => {
        reject(new StorageError('Failed to open local storage database', this.dbName, request.error));
      };
    });
  }

  private getStore(mode: IDBTransactionMode): IDBObjectStore {
    if (!this.db) throw new StorageError('Storage is not initialized', this.dbName);
    const tx = this.db.transaction(this.storeName, mode);
    return tx.objectStore(this.storeName);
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
    const safe = assertSafePath(path);
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      try {
        const store = this.getStore('readwrite');
        const req = store.put(contents.slice(), safe);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(new StorageError('Failed to write local file', safe, req.error));
      } catch (err) {
        reject(new StorageError('Failed to write local file', safe, err));
      }
    });
  }

  async readBinary(path: string): Promise<Uint8Array | null> {
    const safe = assertSafePath(path);
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      try {
        const store = this.getStore('readonly');
        const req = store.get(safe);
        req.onsuccess = () => {
          const res = req.result;
          if (!res) {
            resolve(null);
          } else if (res instanceof Uint8Array) {
            resolve(res);
          } else if (res instanceof ArrayBuffer) {
            resolve(new Uint8Array(res));
          } else {
            resolve(new Uint8Array(res));
          }
        };
        req.onerror = () => reject(new StorageError('Failed to read local file', safe, req.error));
      } catch (err) {
        reject(new StorageError('Failed to read local file', safe, err));
      }
    });
  }

  async list(prefix: string): Promise<string[]> {
    const normalized = prefix.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      try {
        const store = this.getStore('readonly');
        const req = store.getAllKeys();
        req.onsuccess = () => {
          const allKeys = (req.result as string[]) || [];
          const matched = allKeys
            .filter((key) => typeof key === 'string')
            .filter((key) => {
              if (normalized === '') return !key.includes('.tmp-');
              return (
                (key.startsWith(`${normalized}/`) || key === normalized) &&
                !key.includes('.tmp-')
              );
            })
            .sort();
          resolve(matched);
        };
        req.onerror = () => reject(new StorageError('Failed to list files', prefix, req.error));
      } catch (err) {
        reject(new StorageError('Failed to list files', prefix, err));
      }
    });
  }

  async remove(path: string): Promise<void> {
    const safe = assertSafePath(path);
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      try {
        const store = this.getStore('readwrite');
        const req = store.delete(safe);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(new StorageError('Failed to remove file', safe, req.error));
      } catch (err) {
        reject(new StorageError('Failed to remove file', safe, err));
      }
    });
  }

  async exists(path: string): Promise<boolean> {
    const safe = assertSafePath(path);
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      try {
        const store = this.getStore('readonly');
        const req = store.count(safe);
        req.onsuccess = () => resolve(req.result > 0);
        req.onerror = () => reject(new StorageError('Failed to check file existence', safe, req.error));
      } catch (err) {
        reject(new StorageError('Failed to check file existence', safe, err));
      }
    });
  }

  async usage(): Promise<{ used: number; quota: number } | null> {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      return {
        used: estimate.usage ?? 0,
        quota: estimate.quota ?? 0,
      };
    }
    return null;
  }

  async clear(): Promise<void> {
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      try {
        const store = this.getStore('readwrite');
        const req = store.clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(new StorageError('Failed to clear storage', this.dbName, req.error));
      } catch (err) {
        reject(new StorageError('Failed to clear storage', this.dbName, err));
      }
    });
  }
}
