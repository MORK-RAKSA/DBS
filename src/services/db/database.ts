import { z } from 'zod';
import { uuid } from '@/lib/id';
import { nowIso } from '@/lib/date';
import {
  COLLECTION_NAMES,
  COLLECTIONS,
  SCHEMA_VERSION,
  type AnyRecord,
  type CollectionName,
  type ConflictRecord,
  type EntityOf,
  type SchoolProfile,
  type SyncOp,
  type SyncState,
} from '@/types/domain';
import {
  openJson,
  openRecord,
  sealJson,
  sealRecord,
  type SealedRecord,
} from '@/services/crypto/vault';
import type { FileStore } from '@/services/storage';
import { SyncOutbox } from '@/services/sync/outbox';
import { AppError } from './errors';
import {
  createRepositories,
  type Actor,
  type RepositoryHost,
  type RepositoryMap,
} from './repository';
import { validateRecord, type RuleAction } from './rules';
import { describeEntity } from './audit';
import { syncRecordToFirestore } from '@/services/firebase/firestore';

const sealedEnvelopeSchema = z.object({
  v: z.literal(1),
  id: z.string(),
  collection: z.string(),
  revision: z.number(),
  updatedAt: z.string(),
  deleted: z.boolean(),
  cipher: z.object({ iv: z.string(), data: z.string() }),
});

const SYNC_STATE_PATH = 'meta/sync.json';
const CONFLICTS_PATH = 'meta/conflicts.json';
const SYNC_AAD = 'sync:state';
const CONFLICTS_AAD = 'sync:conflicts';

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
 * - outbox + per-record `syncedRevision` so a crash cannot lose a write
 */
export class SchoolDatabase implements RepositoryHost {
  readonly deviceId: string;
  readonly outbox: SyncOutbox;
  readonly repos: RepositoryMap;
  actor: Actor | null = null;
  systemMode = false;
  version = 0;
  initialized = false;
  diagnostics: LoadDiagnostic[] = [];
  syncState: SyncState;
  conflicts: ConflictRecord[] = [];
  private store!: FileStore;
  private data = new Map<CollectionName, Map<string, AnyRecord>>();
  private listeners = new Set<() => void>();
  private locks = new Map<string, Promise<unknown>>();
  private lockEnabled = true;

  constructor(deviceId: string, store?: FileStore) {
    this.deviceId = deviceId;
    this.syncState = {
      lastSyncAt: null,
      lastPushAt: null,
      lastPullAt: null,
      drivePageToken: null,
      driveChangesToken: null,
      status: 'OFFLINE',
      lastError: '',
      conflictCount: 0,
      pendingCount: 0,
      rootFolderId: null,
      folderIds: {},
      retryCount: 0,
    };
    this.outbox = new SyncOutbox(
      // The store is attached during init; outbox operations only run afterwards.
      {
        readText: (path) => this.requireStore().readText(path),
        writeText: (path, contents) => this.requireStore().writeText(path, contents),
      } as FileStore,
    );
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
    await this.outbox.load();
    await this.loadSyncMeta();
    await this.rebuildOutbox();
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
        if (!raw) continue;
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

  private async loadSyncMeta(): Promise<void> {
    const raw = await this.store.readText(SYNC_STATE_PATH);
    this.syncState = await openJson<SyncState>(SYNC_AAD, raw, this.syncState);
    const conflictsRaw = await this.store.readText(CONFLICTS_PATH);
    const conflicts = await openJson<ConflictRecord[]>(CONFLICTS_AAD, conflictsRaw, []);
    this.conflicts = Array.isArray(conflicts) ? conflicts : [];
    this.syncState.conflictCount = this.conflicts.filter((c) => !c.resolvedAt).length;
    this.syncState.pendingCount = this.outbox.pendingCount();
  }

  /** Re-creates operations lost by a interrupted journal write. */
  private async rebuildOutbox(): Promise<number> {
    const candidates: {
      entityType: string;
      entityId: string;
      op: Parameters<SyncOutbox['enqueue']>[0];
    }[] = [];
    for (const name of COLLECTION_NAMES) {
      for (const record of this.data.get(name)?.values() ?? []) {
        if (record.previewBatchId) continue;
        const meta = record as { revision: number; syncedRevision?: number };
        if (meta.revision > (meta.syncedRevision ?? 0)) {
          const sealed = await sealRecord(name, record as never);
          candidates.push({
            entityType: name,
            entityId: record.id,
            op: {
              opId: uuid(),
              entityType: name,
              entityId: record.id,
              baseRevision: meta.syncedRevision ?? 0,
              payload: JSON.stringify(sealed),
              action: record.deleted ? 'DELETE' : 'UPSERT',
              createdAt: nowIso(),
              attempts: 0,
              lastError: '',
              status: 'PENDING',
              nextAttemptAt: null,
            },
          });
        }
      }
    }
    const added = await this.outbox.rebuildFrom(candidates);
    this.syncState.pendingCount = this.outbox.pendingCount();
    return added;
  }

  /* --------------------------------------------------------------- reads */

  /** Raw, permission-free access used by domain rules and sync internals. */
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
    options: { previous?: EntityOf<K>; enqueue: boolean },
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
      if (options.enqueue && !record.previewBatchId) {
        await this.outbox.enqueue({
          opId: uuid(),
          entityType: collection,
          entityId: record.id,
          baseRevision: (previous as { syncedRevision?: number } | undefined)?.syncedRevision ?? 0,
          payload: serialized,
          action: record.deleted ? 'DELETE' : 'UPSERT',
          createdAt: nowIso(),
          attempts: 0,
          lastError: '',
          status: 'PENDING',
          nextAttemptAt: null,
        });
      }
      const target = this.data.get(collection);
      if (!target) throw new AppError('Unknown collection.', 'STORAGE');
      target.set(record.id, record as AnyRecord);
      this.syncState.pendingCount = this.outbox.pendingCount();
      this.bump();
      if (!record.previewBatchId)
        void syncRecordToFirestore(collection, record as AnyRecord).catch(() => undefined);
      if (collection !== 'auditEvents' && options.enqueue && !record.previewBatchId) {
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
    options: { enqueue: boolean },
  ): Promise<void> {
    if (entries.length === 0) return;
    await this.lock(collection, async () => {
      const target = this.data.get(collection);
      if (!target) throw new AppError('Unknown collection.', 'STORAGE');
      const store = this.requireStore();

      const opsToEnqueue: SyncOp[] = [];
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

        if (options.enqueue && !record.previewBatchId) {
          opsToEnqueue.push({
            opId: uuid(),
            entityType: collection,
            entityId: record.id,
            baseRevision: (previous as { syncedRevision?: number } | undefined)?.syncedRevision ?? 0,
            payload: serialized,
            action: record.deleted ? 'DELETE' : 'UPSERT',
            createdAt: nowIso(),
            attempts: 0,
            lastError: '',
            status: 'PENDING',
            nextAttemptAt: null,
          });
        }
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

      // Enqueue to outbox in a single durable write
      if (opsToEnqueue.length > 0) {
        await this.outbox.enqueueMany(opsToEnqueue);
      }

      this.syncState.pendingCount = this.outbox.pendingCount();
      this.bump();

      if (collection !== 'auditEvents' && options.enqueue) {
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
    await this.commit('auditEvents', parsed.data, 'create', { enqueue: true });
  }

  /** Writes a remote record locally without enqueueing an outbox operation. */
  async applyRemote<K extends CollectionName>(
    collection: K,
    record: EntityOf<K>,
    options: { writeBase?: boolean } = {},
  ): Promise<void> {
    await this.lock(collection, async () => {
      const sealed = await sealRecord(collection, record as never);
      await this.requireStore().writeText(
        recordPath(collection, record.id),
        JSON.stringify(sealed),
      );
      const target = this.data.get(collection);
      target?.set(record.id, record as AnyRecord);
      await this.outbox.removeFor(collection, record.id);
      if (options.writeBase !== false) {
        await this.writeBase(collection, record as AnyRecord);
      }
      this.syncState.pendingCount = this.outbox.pendingCount();
      this.bump();
    });
  }

  /** Confirms a pushed op; the record no longer counts as dirty. */
  async markSynced<K extends CollectionName>(
    collection: K,
    id: string,
    revision: number,
    opId?: string,
  ): Promise<void> {
    await this.lock(collection, async () => {
      const record = this.read(collection, id);
      if (!record) return;
      if (record.revision === revision) {
        if (record.syncedRevision !== revision) {
          const updated = { ...record, syncedRevision: revision } as EntityOf<K>;
          const sealed = await sealRecord(collection, updated as never);
          await this.requireStore().writeText(recordPath(collection, id), JSON.stringify(sealed));
          const target = this.data.get(collection);
          target?.set(id, updated as AnyRecord);
          await this.writeBase(collection, updated as AnyRecord);
          this.bump();
        } else {
          await this.writeBase(collection, record as AnyRecord);
        }
      }
      if (opId && record.revision === revision) {
        await this.outbox.remove(opId);
      }
      this.syncState.pendingCount = this.outbox.pendingCount();
    });
  }

  /* ------------------------------------------------------ sync base state */

  private basePath(collection: string, id: string): string {
    return `meta/base/${collection}/${id}.json`;
  }

  private baseAad(collection: string, id: string): string {
    return `base:${collection}:${id}`;
  }

  /** Last successfully synchronized version, used for three-way merges. */
  async readBase(collection: CollectionName, id: string): Promise<AnyRecord | null> {
    const raw = await this.requireStore().readText(this.basePath(collection, id));
    return openJson<AnyRecord | null>(this.baseAad(collection, id), raw, null);
  }

  async writeBase(collection: CollectionName, record: AnyRecord): Promise<void> {
    const sealed = await sealJson(this.baseAad(collection, record.id), record);
    await this.requireStore().writeText(this.basePath(collection, record.id), sealed);
  }

  /** Queues the current record for upload (used by conflict resolution). */
  async queueForSync(collection: CollectionName, id: string, baseRevision: number): Promise<void> {
    const record = this.read(collection, id);
    if (!record || record.previewBatchId) return;
    const sealed = await sealRecord(collection, record as never);
    await this.outbox.enqueue({
      opId: uuid(),
      entityType: collection,
      entityId: id,
      baseRevision,
      payload: JSON.stringify(sealed),
      action: record.deleted ? 'DELETE' : 'UPSERT',
      createdAt: nowIso(),
      attempts: 0,
      lastError: '',
      status: 'PENDING',
      nextAttemptAt: null,
    });
    this.syncState.pendingCount = this.outbox.pendingCount();
    this.bump();
  }

  /* ---------------------------------------------------------------- meta */

  async saveSyncState(patch: Partial<SyncState>): Promise<void> {
    this.syncState = { ...this.syncState, ...patch };
    this.syncState.pendingCount = this.outbox.pendingCount();
    this.syncState.conflictCount = this.conflicts.filter((c) => !c.resolvedAt).length;
    const sealed = await sealJson(SYNC_AAD, this.syncState);
    await this.requireStore().writeText(SYNC_STATE_PATH, sealed);
    this.bump();
  }

  async saveConflicts(conflicts: ConflictRecord[]): Promise<void> {
    this.conflicts = conflicts;
    this.syncState.conflictCount = conflicts.filter((c) => !c.resolvedAt).length;
    const sealed = await sealJson(CONFLICTS_AAD, conflicts);
    await this.requireStore().writeText(CONFLICTS_PATH, sealed);
    this.bump();
  }

  async addConflict(conflict: ConflictRecord): Promise<void> {
    const existing = this.conflicts.find(
      (candidate) =>
        candidate.entityType === conflict.entityType &&
        candidate.entityId === conflict.entityId &&
        !candidate.resolvedAt,
    );
    const next = existing
      ? this.conflicts.map((candidate) => (candidate.id === existing.id ? conflict : candidate))
      : [...this.conflicts, conflict];
    await this.saveConflicts(next);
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
