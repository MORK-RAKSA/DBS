import { z } from 'zod';
import { nowIso } from '@/lib/date';
import { uuid } from '@/lib/id';
import { errorMessage } from '@/lib/utils';
import { openRecord, sealRecord } from '@/services/crypto/vault';
import type { SchoolDatabase } from '@/services/db/database';
import { COLLECTIONS, COLLECTION_NAMES, type AnyRecord, type CollectionName, type ConflictRecord } from '@/types/domain';
import { DriveError, type DriveFileMeta, type DrivePort } from '@/services/google-drive/types';
import { applyFieldChoices, mergeRecords } from './merge';

const sealedSchema = z.object({
  v: z.literal(1),
  id: z.string(),
  collection: z.string(),
  revision: z.number().int(),
  updatedAt: z.string(),
  deleted: z.boolean(),
  cipher: z.object({ iv: z.string(), data: z.string() }),
});

export interface SyncResult {
  pushed: number;
  pulled: number;
  conflicts: number;
  errors: string[];
  status: 'SYNCED' | 'PENDING' | 'CONFLICT' | 'FAILED' | 'OFFLINE';
}

interface RemoteCacheEntry {
  files: Map<string, DriveFileMeta>;
}

export class SyncEngine {
  private running: Promise<SyncResult> | null = null;
  private remoteCache = new Map<string, RemoteCacheEntry>();

  constructor(
    private readonly db: SchoolDatabase,
    private readonly drive: DrivePort,
  ) {}

  get isRunning(): boolean {
    return this.running !== null;
  }

  sync(): Promise<SyncResult> {
    if (this.running) return this.running;
    this.running = this.run().finally(() => {
      this.running = null;
      this.remoteCache.clear();
    });
    return this.running;
  }

  private actor(): { id: string; displayName: string } {
    return this.db.actor
      ? { id: this.db.actor.id, displayName: this.db.actor.displayName }
      : { id: 'system', displayName: 'System' };
  }

  /** Marks a record as confirmed at its own revision before a local write. */
  private confirmed(record: AnyRecord): AnyRecord {
    return { ...record, syncedRevision: record.revision };
  }

  private async run(): Promise<SyncResult> {
    const errors: string[] = [];
    let pushed = 0;
    let pulled = 0;
    const startedAt = nowIso();
    await this.db.saveSyncState({ status: 'SYNCING', lastError: '' });

    try {
      const structure = await this.drive.ensureStructure();
      await this.db.saveSyncState({
        rootFolderId: structure.rootFolderId,
        folderIds: structure.folders,
      });
    } catch (error) {
      const message = errorMessage(error);
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      await this.db.saveSyncState({
        status: offline ? 'OFFLINE' : 'FAILED',
        lastError: message.slice(0, 500),
        retryCount: this.db.syncState.retryCount + 1,
      });
      return {
        pushed: 0,
        pulled: 0,
        conflicts: this.db.conflicts.filter((c) => !c.resolvedAt).length,
        errors: [message],
        status: offline ? 'OFFLINE' : 'FAILED',
      };
    }

    const ops = this.db.outbox.all();
    let authorizationExpired = false;
    for (const op of ops) {
      if (op.status === 'FAILED' && (op.lastError?.includes('etag') || op.lastError?.includes('Invalid field selection'))) {
        await this.db.outbox.markAttempt(op.opId, {
          status: 'PENDING',
          attempts: 0,
          lastError: '',
          nextAttemptAt: null,
        });
        op.status = 'PENDING';
        op.nextAttemptAt = null;
      }
      if (op.status === 'FAILED' && op.nextAttemptAt && op.nextAttemptAt > nowIso()) continue;
      try {
        const outcome = await this.pushOne(op.opId);
        if (outcome === 'pushed') pushed += 1;
      } catch (error) {
        const message = errorMessage(error);
        errors.push(message);
        const attempts = op.attempts + 1;
        const backoffMs = Math.min(15 * 60_000, 2000 * 2 ** attempts);
        await this.db.outbox.markAttempt(op.opId, {
          attempts,
          lastError: message.slice(0, 500),
          status: 'FAILED',
          nextAttemptAt: new Date(Date.now() + backoffMs).toISOString(),
        });
        if (error instanceof DriveError && (error.status === 401 || error.reason === 'AUTH')) {
          // Authorization problems are not fixed by retrying other records.
          authorizationExpired = true;
          break;
        }
      }
    }
    if (authorizationExpired) {
      await this.db.saveSyncState({
        status: 'FAILED',
        lastError: 'Google authorization expired. Sign in again.',
      });
    }

    try {
      pulled = await this.pullAll(startedAt, errors);
    } catch (error) {
      errors.push(errorMessage(error));
    }

    const pending = this.db.outbox.pendingCount();
    const conflictCount = this.db.conflicts.filter((c) => !c.resolvedAt).length;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const status: SyncResult['status'] = offline
      ? 'OFFLINE'
      : conflictCount > 0
        ? 'CONFLICT'
        : pending > 0 || errors.length > 0
          ? 'PENDING'
          : 'SYNCED';
    await this.db.saveSyncState({
      status: errors.length > 0 && pending === 0 ? 'FAILED' : status,
      lastSyncAt: errors.length === 0 ? startedAt : this.db.syncState.lastSyncAt,
      lastPushAt: nowIso(),
      lastPullAt: nowIso(),
      lastError: errors[0]?.slice(0, 500) ?? '',
      pendingCount: pending,
      conflictCount,
      retryCount: errors.length > 0 ? this.db.syncState.retryCount + 1 : 0,
    });
    return { pushed, pulled, conflicts: conflictCount, errors, status };
  }

  /* ------------------------------------------------------------------ push */

  private async remoteIndex(collection: string): Promise<Map<string, DriveFileMeta>> {
    const cached = this.remoteCache.get(collection);
    if (cached) return cached.files;
    const files = await this.drive.listFiles(`entities/${collection}`, null);
    const map = new Map<string, DriveFileMeta>();
    for (const file of files) map.set(file.name, file);
    this.remoteCache.set(collection, { files: map });
    return map;
  }

  private async pushOne(opId: string): Promise<'pushed' | 'skipped' | 'conflict'> {
    const op = this.db.outbox.all().find((candidate) => candidate.opId === opId);
    if (!op) return 'skipped';
    const collection = op.entityType as CollectionName;
    if (!(collection in COLLECTIONS)) return 'skipped';
    const schema = COLLECTIONS[collection];
    const sealed = sealedSchema.parse(JSON.parse(op.payload));
    const localRecord = await openRecord<AnyRecord>(collection, sealed);
    const parsedLocal = schema.safeParse(localRecord);
    if (!parsedLocal.success) {
      await this.db.outbox.markAttempt(op.opId, {
        status: 'FAILED',
        lastError: 'Local record failed validation',
        attempts: op.attempts + 1,
        nextAttemptAt: null,
      });
      return 'skipped';
    }
    const remoteFiles = await this.remoteIndex(collection);
    const fileName = `${op.entityId}.json`;
    const remoteMeta = remoteFiles.get(fileName);

    if (!remoteMeta) {
      const uploaded = await this.drive.upload({
        folderKey: `entities/${collection}`,
        fileName,
        content: op.payload,
      });
      remoteFiles.set(fileName, {
        id: uploaded.id,
        name: fileName,
        parentId: '',
        modifiedTime: uploaded.modifiedTime,
        version: uploaded.version,
        size: op.payload.length,
      });
      await this.db.markSynced(collection, op.entityId, localRecord.revision, op.opId);
      return 'pushed';
    }

    const remoteContent = await this.drive.download(remoteMeta.id);
    if (!remoteContent) {
      await this.db.outbox.markAttempt(op.opId, {
        status: 'FAILED',
        lastError: 'Remote file disappeared during sync',
        attempts: op.attempts + 1,
        nextAttemptAt: new Date(Date.now() + 60_000).toISOString(),
      });
      return 'skipped';
    }
    const remoteParagraph = sealedSchema.safeParse(JSON.parse(remoteContent.content));
    if (!remoteParagraph.success) {
      await this.db.outbox.markAttempt(op.opId, {
        status: 'FAILED',
        lastError: 'Remote file is not a valid school record',
        attempts: op.attempts + 1,
        nextAttemptAt: null,
      });
      return 'skipped';
    }
    const remoteSealed = remoteParagraph.data;
    const remoteRecord = await openRecord<AnyRecord>(collection, remoteSealed);
    const parsedRemote = schema.safeParse(remoteRecord);
    if (!parsedRemote.success) {
      await this.db.outbox.markAttempt(op.opId, {
        status: 'FAILED',
        lastError: 'Remote record failed schema validation',
        attempts: op.attempts + 1,
        nextAttemptAt: null,
      });
      return 'skipped';
    }
    const base = await this.db.readBase(collection, op.entityId);
    const merged = mergeRecords(localRecord, remoteRecord, base, this.actor());

    if (merged.status === 'conflict') {
      const conflict: ConflictRecord = {
        id: uuid(),
        entityType: collection,
        entityId: op.entityId,
        localRevision: localRecord.revision,
        remoteRevision: remoteRecord.revision,
        localUpdatedAt: localRecord.updatedAt,
        remoteUpdatedAt: remoteRecord.updatedAt,
        fields: merged.conflicts,
        localPayload: op.payload,
        remotePayload: remoteContent.content,
        detectedAt: nowIso(),
        resolvedAt: null,
        resolvedBy: null,
        resolution: null,
      };
      await this.db.addConflict(conflict);
      await this.db.outbox.markAttempt(op.opId, {
        status: 'FAILED',
        lastError: 'Conflict: overlapping edits need manual resolution',
        attempts: op.attempts,
        nextAttemptAt: null,
      });
      await this.db.appendAudit({
        action: 'SYNC_CONFLICT',
        entityType: collection,
        entityId: op.entityId,
        summary: `Conflict detected on ${merged.conflicts.map((c) => c.field).join(', ')}`,
      });
      return 'conflict';
    }

    if (merged.status === 'equal') {
      await this.db.markSynced(collection, op.entityId, localRecord.revision, op.opId);
      return 'skipped';
    }

    const mergedRecord = this.confirmed(merged.record);
    const mergedSealed = await sealRecord(collection, mergedRecord as never);
    await this.drive.update(remoteMeta.id, JSON.stringify(mergedSealed));
    await this.db.applyRemote(collection, mergedRecord as never);
    await this.db.appendAudit({
      action: 'SYNC_MERGE',
      entityType: collection,
      entityId: op.entityId,
      summary: `Merged changes: ${merged.mergedFields.join(', ')}`,
    });
    return 'pushed';
  }

  /* ------------------------------------------------------------------ pull */

  private async pullAll(_startedAt: string, errors: string[]): Promise<number> {
    let pulled = 0;
    const since = this.db.syncState.lastPullAt
      ? new Date(new Date(this.db.syncState.lastPullAt).getTime() - 5 * 60_000).toISOString()
      : null;
    for (const collection of COLLECTION_NAMES) {
      if (!(collection in COLLECTIONS)) continue;
      let files: DriveFileMeta[];
      try {
        files = await this.drive.listFiles(`entities/${collection}`, since);
      } catch (error) {
        errors.push(`${collection}: ${errorMessage(error)}`);
        continue;
      }
      for (const file of files) {
        const entityId = file.name.replace(/\.json$/, '');
        try {
          const local = this.db.read(collection, entityId);
          const pending = this.db.outbox.find(collection, entityId);
          if (pending) continue; // the push path owns this record
          if (
            local &&
            local.syncedRevision === local.revision &&
            file.modifiedTime <= local.updatedAt
          ) {
            continue;
          }
          const content = await this.drive.download(file.id);
          if (!content) continue;
          const envelope = sealedSchema.safeParse(JSON.parse(content.content));
          if (!envelope.success) {
            errors.push(`${collection}/${entityId}: unreadable remote envelope`);
            continue;
          }
          const remoteRecord = await openRecord<AnyRecord>(collection, envelope.data);
          const parsed = COLLECTIONS[collection].safeParse(remoteRecord);
          if (!parsed.success) {
            errors.push(`${collection}/${entityId}: remote record failed validation`);
            continue;
          }
          if (local && local.revision > remoteRecord.revision) continue;
          if (
            local &&
            local.revision === remoteRecord.revision &&
            local.updatedAt === remoteRecord.updatedAt
          ) {
            await this.db.markSynced(collection, entityId, local.revision);
            continue;
          }
          if (local && local.syncedRevision === local.revision) {
            const merged = mergeRecords(local, remoteRecord, await this.db.readBase(collection, entityId), this.actor());
            if (merged.status === 'conflict') {
              await this.db.addConflict({
                id: uuid(),
                entityType: collection,
                entityId,
                localRevision: local.revision,
                remoteRevision: remoteRecord.revision,
                localUpdatedAt: local.updatedAt,
                remoteUpdatedAt: remoteRecord.updatedAt,
                fields: merged.conflicts,
                localPayload: '',
                remotePayload: content.content,
                detectedAt: nowIso(),
                resolvedAt: null,
                resolvedBy: null,
                resolution: null,
              });
              errors.push(`${collection}/${entityId}: conflicting remote update`);
              continue;
            }
            await this.db.applyRemote(collection, this.confirmed(merged.record) as never);
            await this.db.queueForSync(collection, entityId, remoteRecord.revision);
            pulled += 1;
            continue;
          }
          await this.db.applyRemote(
            collection,
            this.confirmed(parsed.data as AnyRecord) as never,
          );
          pulled += 1;
        } catch (error) {
          errors.push(`${collection}/${entityId}: ${errorMessage(error)}`);
        }
      }
    }
    return pulled;
  }

  /* -------------------------------------------------------- conflict handling */

  async resolveConflict(
    conflictId: string,
    resolution: 'LOCAL' | 'REMOTE' | 'MERGED',
    choices: Record<string, 'LOCAL' | 'REMOTE'> = {},
  ): Promise<void> {
    const conflict = this.db.conflicts.find((candidate) => candidate.id === conflictId);
    if (!conflict) throw new Error('Conflict not found');
    const collection = conflict.entityType as CollectionName;
    if (!(collection in COLLECTIONS)) throw new Error('Unknown conflict collection');
    const remoteEnvelope = sealedSchema.parse(JSON.parse(conflict.remotePayload));
    const remoteRecord = await openRecord<AnyRecord>(collection, remoteEnvelope);
    const actor = this.actor();

    if (resolution === 'REMOTE') {
      await this.db.applyRemote(collection, this.confirmed(remoteRecord) as never);
    } else if (resolution === 'LOCAL') {
      const local = this.db.read(collection, conflict.entityId);
      if (!local) throw new Error('Local record no longer exists');
      const resolvedLocal: AnyRecord = {
        ...local,
        revision: Math.max(local.revision, remoteRecord.revision) + 1,
        updatedAt: nowIso(),
        updatedBy: actor.id,
        syncedRevision: local.syncedRevision,
      };
      await this.db.applyRemote(collection, resolvedLocal as never, { writeBase: false });
      await this.db.queueForSync(collection, conflict.entityId, remoteRecord.revision);
    } else {
      const local = this.db.read(collection, conflict.entityId);
      if (!local) throw new Error('Local record no longer exists');
      const perField: Record<string, 'LOCAL' | 'REMOTE'> = {};
      for (const field of conflict.fields) {
        perField[field.field] = choices[field.field] ?? 'LOCAL';
      }
      const merged = { ...applyFieldChoices(local, remoteRecord, perField, actor) } as AnyRecord;
      merged.syncedRevision = local.syncedRevision;
      await this.db.applyRemote(collection, merged as never, { writeBase: false });
      await this.db.queueForSync(collection, conflict.entityId, remoteRecord.revision);
    }

    const next = this.db.conflicts.map((candidate) =>
      candidate.id === conflictId
        ? {
            ...candidate,
            resolvedAt: nowIso(),
            resolvedBy: actor.id,
            resolution,
          }
        : candidate,
    );
    await this.db.saveConflicts(next);
    await this.db.appendAudit({
      action: 'CONFLICT_RESOLVE',
      entityType: collection,
      entityId: conflict.entityId,
      summary: `Resolved conflict as ${resolution}`,
    });
  }
}
