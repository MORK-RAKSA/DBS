import { z } from 'zod';
import { uuid } from '@/lib/id';
import { nowIso } from '@/lib/date';
import {
  COLLECTION_NAMES,
  COLLECTIONS,
  SCHEMA_VERSION,
  type AnyRecord,
  type CollectionName,
  type EntityOf,
  type SchoolProfile,
} from '@/types/domain';
import {
  openRecord,
  sealRecord,
  type SealedRecord,
} from '@/services/crypto/vault';
import type { FileStore } from '@/services/storage';
import { AppError } from './errors';
import {
  createRepositories,
  type Actor,
  type RepositoryHost,
  type RepositoryMap,
} from './repository';
import { validateRecord, type RuleAction } from './rules';
import { describeEntity } from './audit';

const sealedEnvelopeSchema = z.object({
  v: z.literal(1),
  id: z.string(),
  collection: z.string(),
  revision: z.number(),
  updatedAt: z.string(),
  deleted: z.boolean(),
  cipher: z.object({ iv: z.string(), data: z.string() }),
});

export interface LoadDiagnostic {
  collection: CollectionName | 'meta';
  file: string;
  message: string;
}

export function recordPath(collection: string, id: string): string {
  return `records/${collection}/${id}.json`;
}

/**
 * Local-first database.
 *
 * - one encrypted file per record (no monolithic JSON)
 * - atomic writes via the storage adapter
 * - schema validation at every boundary
 * - tombstones for deletion
 */
export class SchoolDatabase implements RepositoryHost {
  readonly deviceId: string;
  readonly repos: RepositoryMap;
  actor: Actor | null = null;
  systemMode = false;
  version = 0;
  initialized = false;
  diagnostics: LoadDiagnostic[] = [];
  private store!: FileStore;
  private data = new Map<CollectionName, Map<string, AnyRecord>>();
  private listeners = new Set<() => void>();
  private locks = new Map<string, Promise<unknown>>();
  private lockEnabled = true;

  constructor(deviceId: string, store?: FileStore) {
    this.deviceId = deviceId;
    this.repos = createRepositories(this);
    if (store) this.store = store;
  }

  private requireStore(): FileStore {
    if (!this.store) throw new AppError('Local storage is not initialized.', 'STORAGE');
    return this.store;
  }

  getStore(): FileStore {
    return this.requireStore();
  }

  /* ------------------------------------------------------------ lifecycle */

  async init(store: FileStore): Promise<void> {
    this.store = store;
    await store.init();
    for (const name of COLLECTION_NAMES) this.data.set(name, new Map());
    this.diagnostics = [];
    for (const name of COLLECTION_NAMES) {
      await this.loadCollection(name);
    }
    this.initialized = true;
    this.bump();
  }

  private async loadCollection(collection: CollectionName): Promise<void> {
    const files = await this.store.list(`records/${collection}`);
    const schema = this.schemaFor(collection);
    const target = this.data.get(collection);
    if (!target) return;
    for (const file of files) {
      const fileName = file.split('/').pop() ?? file;
      try {
        const raw = await this.store.readText(file);
        if (!raw) throw new Error('The record file is empty.');
        const envelope = sealedEnvelopeSchema.parse(JSON.parse(raw));
        if (envelope.collection !== collection) {
          throw new Error('Envelope collection mismatch');
        }
        if (envelope.id !== fileName.replace(/\.json$/, '')) {
          throw new Error('Envelope id does not match its file name');
        }
        const payload = await openRecord<Record<string, unknown>>(collection, envelope);
        if (payload.id !== envelope.id) throw new Error('Decrypted id mismatch');
        if (typeof payload.schemaVersion === 'number' && payload.schemaVersion > SCHEMA_VERSION) {
          throw new Error(
            `Record was written by a newer app version (schema ${payload.schemaVersion}).`,
          );
        }
        const parsed = schema.safeParse(payload);
        if (!parsed.success) {
          throw new Error(parsed.error.issues.map((issue) => issue.message).join('; '));
        }
        target.set(envelope.id, parsed.data as AnyRecord);
      } catch (error) {
        this.diagnostics.push({
          collection,
          file,
          message: error instanceof Error ? error.message : 'Unreadable record',
        });
      }
    }
    if (
      COLLECTIONS[collection] &&
      target.size > 1 &&
      (collection === 'school' || collection === 'settings')
    ) {
      this.diagnostics.push({
        collection,
        file: `records/${collection}`,
        message: 'More than one singleton record found; the most recently updated is used.',
      });
    }
  }

  /* --------------------------------------------------------------- reads */

  /** Raw, permission-free access used by domain rules and backup utilities. */
  list<K extends CollectionName>(name: K): EntityOf<K>[] {
    return [...(this.data.get(name)?.values() ?? [])] as EntityOf<K>[];
  }

  read<K extends CollectionName>(name: K, id: string): EntityOf<K> | undefined {
    return this.data.get(name)?.get(id) as EntityOf<K> | undefined;
  }

  school(): SchoolProfile | null {
    const records = this.list('school');
    if (records.length === 0) return null;
    return [...records].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
  }

  /** A teacher can resolve their own assignment identity without directory access. */
  currentTeacherProfile(): EntityOf<'teachers'> | null {
    const actor = this.actor;
    if (!actor || actor.role !== 'TEACHER') return null;
    const user = this.read('users', actor.id);
    const teacherId = user?.teacherId;
    return (
      this.list('teachers').find(
        (teacher) =>
          !teacher.deleted &&
          (teacherId
            ? teacher.id === teacherId
            : Boolean(teacher.email) && teacher.email.toLowerCase() === actor.email.toLowerCase()),
      ) ?? null
    );
  }

  settings(): EntityOf<'settings'> | null {
    const records = this.list('settings');
    if (records.length === 0) return null;
    return [...records].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
  }

  schemaFor<K extends CollectionName>(collection: K) {
    return COLLECTIONS[collection];
  }

  get version_(): number {
    return this.version;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  bump(): void {
    this.version += 1;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // A faulty subscriber must not break persistence.
      }
    }
  }

  /* ------------------------------------------------------------- mutations */

  private lock<T>(key: string, task: () => Promise<T>): Promise<T> {
    if (!this.lockEnabled) return task();
    const previous = this.locks.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    this.locks.set(
      key,
      next.catch(() => undefined),
    );
    return next;
  }

  async commit<K extends CollectionName>(
    collection: K,
    record: EntityOf<K>,
    action: RuleAction,
    options: { previous?: EntityOf<K>; audit: boolean },
  ): Promise<void> {
    await this.lock(collection, async () => {
      const previous = options.previous ?? this.read(collection, record.id);
      validateRecord(
        {
          collection,
          record: record as never,
          previous: previous as never,
          action,
        },
        this,
      );
      const sealed = await sealRecord(collection, record as never);
      const serialized = JSON.stringify(sealed);
      await this.requireStore().writeText(recordPath(collection, record.id), serialized);
      const target = this.data.get(collection);
      if (!target) throw new AppError('Unknown collection.', 'STORAGE');
      target.set(record.id, record as AnyRecord);
      this.bump();
      if (collection !== 'auditEvents' && options.audit && !record.previewBatchId) {
        await this.appendAudit({
          action: action.toUpperCase(),
          entityType: collection,
          entityId: record.id,
          summary: describeEntity(collection, record as never),
        }).catch(() => undefined);
      }
    });
  }

  async commitMany<K extends CollectionName>(
    collection: K,
    entries: {
      record: EntityOf<K>;
      action: RuleAction;
      previous?: EntityOf<K>;
    }[],
    options: { audit: boolean },
  ): Promise<void> {
    if (entries.length === 0) return;
    await this.lock(collection, async () => {
      const target = this.data.get(collection);
      if (!target) throw new AppError('Unknown collection.', 'STORAGE');
      const store = this.requireStore();

      const prepared: { record: EntityOf<K>; serialized: string }[] = [];

      for (const entry of entries) {
        const { record, action, previous = this.read(collection, record.id) } = entry;
        validateRecord(
          {
            collection,
            record: record as never,
            previous: previous as never,
            action,
          },
          this,
        );
        const sealed = await sealRecord(collection, record as never);
        const serialized = JSON.stringify(sealed);
        prepared.push({ record, serialized });
        target.set(record.id, record as AnyRecord);
      }

      // Write record files in parallel chunks of 50 for rapid I/O throughput
      const CHUNK_SIZE = 50;
      for (let i = 0; i < prepared.length; i += CHUNK_SIZE) {
        const chunk = prepared.slice(i, i + CHUNK_SIZE);
        await Promise.all(
          chunk.map(({ record, serialized }) =>
            store.writeText(recordPath(collection, record.id), serialized),
          ),
        );
      }

      this.bump();

      if (collection !== 'auditEvents' && options.audit) {
        await this.appendAudit({
          action: 'BULK_IMPORT',
          entityType: collection,
          entityId: entries[0]?.record.id ?? 'bulk',
          summary: `Batch imported ${entries.length} ${collection}`,
        }).catch(() => undefined);
      }
    });
  }

  async appendAudit(input: {
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<void> {
    if (!this.actor) return;
    const timestamp = nowIso();
    const audit = {
      id: uuid(),
      schemaVersion: SCHEMA_VERSION,
      revision: 1,
      syncedRevision: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: this.actor.id,
      updatedBy: this.actor.id,
      deleted: false,
      deletedAt: null,
      lastDeviceId: this.deviceId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary.slice(0, 500),
      actorId: this.actor.id,
      actorEmail: this.actor.email,
      actorRole: this.actor.role,
      metadata: input.metadata ?? {},
    };
    const parsed = COLLECTIONS.auditEvents.safeParse(audit);
    if (!parsed.success) return;
    await this.commit('auditEvents', parsed.data, 'create', { audit: true });
  }

  /* ------------------------------------------------------- backup support */

  /** Exports decrypted records for a local backup archive (caller encrypts). */
  exportSnapshot(): { collection: CollectionName; record: AnyRecord }[] {
    const rows: { collection: CollectionName; record: AnyRecord }[] = [];
    for (const collection of COLLECTION_NAMES) {
      for (const record of this.data.get(collection)?.values() ?? []) {
        rows.push({ collection, record });
      }
    }
    return rows;
  }

  /** Sealed record read for backup of ciphertext (no decryption needed). */
  async readSealed(collection: CollectionName, id: string): Promise<SealedRecord | null> {
    const raw = await this.requireStore().readText(recordPath(collection, id));
    if (!raw) return null;
    try {
      return sealedEnvelopeSchema.parse(JSON.parse(raw)) as SealedRecord;
    } catch {
      return null;
    }
  }

  stats(): Record<CollectionName, number> {
    const out = {} as Record<CollectionName, number>;
    for (const name of COLLECTION_NAMES) out[name] = this.data.get(name)?.size ?? 0;
    return out;
  }

  /** Test seam: disables per-collection write serialisation. */
  setLocking(enabled: boolean): void {
    this.lockEnabled = enabled;
  }
}
