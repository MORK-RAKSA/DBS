import {
  assertSafePath,
  type FileStore,
  StorageError,
  tempPathFor,
} from './types';

/** Deterministic, dependency-free store for unit tests and the sync harness. */
export class MemoryFileStore implements FileStore {
  readonly kind = 'memory' as const;
  private readonly files = new Map<string, Uint8Array>();

  constructor(private readonly failAfterWrites: number = Number.POSITIVE_INFINITY) {}

  private writes = 0;

  async init(): Promise<void> {}

  async readText(path: string): Promise<string | null> {
    const bytes = this.files.get(assertSafePath(path));
    if (!bytes) return null;
    return new TextDecoder().decode(bytes);
  }

  async writeText(path: string, contents: string): Promise<void> {
    await this.writeBinary(path, new TextEncoder().encode(contents));
  }

  async writeBinary(path: string, contents: Uint8Array): Promise<void> {
    const safe = assertSafePath(path);
    this.writes += 1;
    if (this.writes > this.failAfterWrites) {
      throw new StorageError('Simulated disk failure', safe);
    }
    // Emulate atomic rename: the target only appears once fully written.
    const temp = tempPathFor(safe);
    this.files.set(temp, contents.slice());
    this.files.set(safe, this.files.get(temp)!.slice());
    this.files.delete(temp);
  }

  async readBinary(path: string): Promise<Uint8Array | null> {
    const bytes = this.files.get(assertSafePath(path));
    return bytes ? bytes.slice() : null;
  }

  async list(prefix: string): Promise<string[]> {
    const normalized = prefix.replace(/\/+$/, '');
    return [...this.files.keys()]
      .filter((key) => key.startsWith(`${normalized}/`))
      .filter((key) => !key.includes('.tmp-'))
      .sort();
  }

  async remove(path: string): Promise<void> {
    this.files.delete(assertSafePath(path));
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(assertSafePath(path));
  }

  async usage(): Promise<{ used: number; quota: number } | null> {
    let used = 0;
    for (const bytes of this.files.values()) used += bytes.byteLength;
    return { used, quota: Number.MAX_SAFE_INTEGER };
  }

  async clear(): Promise<void> {
    this.files.clear();
  }

  /** Test helper: corrupt a stored file. */
  corrupt(path: string): void {
    this.files.set(assertSafePath(path), new TextEncoder().encode('{not-json'));
  }
}
