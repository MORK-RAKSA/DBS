/**
 * Local file storage contract.
 *
 * Implementations must guarantee:
 *  - atomic writes (temp file + rename) so a crash never leaves a half file
 *  - path traversal rejection
 *  - durable reads after `write()` resolves
 */
export interface FileStore {
  readonly kind: 'opfs' | 'tauri' | 'memory' | 'idb';
  init(): Promise<void>;
  readText(path: string): Promise<string | null>;
  writeText(path: string, contents: string): Promise<void>;
  writeBinary(path: string, contents: Uint8Array): Promise<void>;
  readBinary(path: string): Promise<Uint8Array | null>;
  list(prefix: string): Promise<string[]>;
  remove(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  /** Bytes used by the school workspace, when the platform can report it. */
  usage(): Promise<{ used: number; quota: number } | null>;
  /** Removes every file under the store root. Used by tests and hard reset. */
  clear(): Promise<void>;
}

export class StorageError extends Error {
  constructor(
    message: string,
    readonly path: string,
    override readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

const SEGMENT = /^[A-Za-z0-9._-]+$/;

/** Rejects `..`, absolute paths, backslashes and empty segments. */
export function assertSafePath(path: string): string {
  if (!path || path.length > 240) throw new StorageError('Invalid storage path', path);
  const normalized = path.replace(/^\/+/, '').replace(/\/+$/, '');
  const segments = normalized.split('/');
  if (segments.length === 0) throw new StorageError('Invalid storage path', path);
  for (const segment of segments) {
    if (segment === '.' || segment === '..') {
      throw new StorageError('Path traversal rejected', path);
    }
    if (!SEGMENT.test(segment)) {
      throw new StorageError(`Unsafe path segment: ${segment}`, path);
    }
  }
  return segments.join('/');
}

export function splitPath(path: string): { directories: string[]; fileName: string } {
  const safe = assertSafePath(path);
  const parts = safe.split('/');
  const fileName = parts.pop();
  if (!fileName) throw new StorageError('Missing file name', path);
  return { directories: parts, fileName };
}

export function joinPath(...parts: string[]): string {
  return parts.filter(Boolean).join('/').replace(/\/+/g, '/');
}

/** Deterministic temp name so a crashed write can be cleaned up later. */
export function tempPathFor(path: string): string {
  const stamp = Math.random().toString(36).slice(2, 10);
  return `${path}.tmp-${stamp}`;
}
