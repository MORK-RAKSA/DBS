import { invoke } from '@tauri-apps/api/core';
import {
  assertSafePath,
  type FileStore,
  StorageError,
} from './types';

/**
 * Tauri adapter. All file IO happens in Rust (see src-tauri/src/storage.rs)
 * using an atomic temp-write + rename inside the app data directory, so the
 * WebView never receives an absolute path it could traverse.
 */
export class TauriFileStore implements FileStore {
  readonly kind = 'tauri' as const;

  async init(): Promise<void> {
    await invoke('storage_init');
  }

  async readText(path: string): Promise<string | null> {
    return invoke<string | null>('storage_read_text', { path: assertSafePath(path) });
  }

  async writeText(path: string, contents: string): Promise<void> {
    await invoke('storage_write_text', { path: assertSafePath(path), contents });
  }

  async writeBinary(path: string, contents: Uint8Array): Promise<void> {
    await invoke('storage_write_binary', {
      path: assertSafePath(path),
      data: Array.from(contents),
    });
  }

  async readBinary(path: string): Promise<Uint8Array | null> {
    const values = await invoke<number[] | null>('storage_read_binary', {
      path: assertSafePath(path),
    });
    return values ? new Uint8Array(values) : null;
  }

  async list(prefix: string): Promise<string[]> {
    return invoke<string[]>('storage_list', { prefix: assertSafePath(prefix) });
  }

  async remove(path: string): Promise<void> {
    await invoke('storage_remove', { path: assertSafePath(path) });
  }

  async exists(path: string): Promise<boolean> {
    return invoke<boolean>('storage_exists', { path: assertSafePath(path) });
  }

  async usage(): Promise<{ used: number; quota: number } | null> {
    try {
      const used = await invoke<number>('storage_usage');
      return { used, quota: 0 };
    } catch {
      return null;
    }
  }

  async clear(): Promise<void> {
    await invoke('storage_clear');
  }
}

/** OS credential storage for the device data key (and refresh token). */
export async function keychainSet(name: string, value: string): Promise<void> {
  try {
    await invoke('keyring_set', { name, value });
  } catch (error) {
    throw new StorageError('Unable to store credential in the OS keychain', name, error);
  }
}

export async function keychainGet(name: string): Promise<string | null> {
  try {
    return await invoke<string | null>('keyring_get', { name });
  } catch {
    return null;
  }
}

export async function keychainDelete(name: string): Promise<void> {
  try {
    await invoke('keyring_delete', { name });
  } catch {
    // Deleting a missing entry is a no-op.
  }
}
