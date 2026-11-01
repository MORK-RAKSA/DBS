import { z } from 'zod';
import { nowIso } from '@/lib/date';
import type { FileStore } from '@/services/storage';
import { openJson, sealJson } from '@/services/crypto/vault';
import { syncOp, type SyncOp } from '@/types/domain';

/**
 * Durable outbox of local operations awaiting Google Drive confirmation.
 *
 * The outbox is an ordered, encrypted journal. Because every record also
 * tracks `syncedRevision`, the queue can be rebuilt from record state if the
 * journal file is lost or the app crashes mid-write — a pending write is never
 * silently dropped.
 */
const OUTBOX_PATH = 'meta/outbox.json';
const AAD = 'sync:outbox';
const fileSchema = z.object({ v: z.literal(1), ops: z.array(syncOp) });
type OutboxFile = z.infer<typeof fileSchema>;

export class SyncOutbox {
  private ops: SyncOp[] = [];
  private loaded = false;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(private readonly store: FileStore) {}

  async load(): Promise<SyncOp[]> {
    const raw = await this.store.readText(OUTBOX_PATH);
    const parsed = await openJson<OutboxFile>(AAD, raw, { v: 1, ops: [] });
    const valid = fileSchema.safeParse(parsed);
    this.ops = valid.success ? valid.data.ops : [];
    this.loaded = true;
    return this.all();
  }

  all(): SyncOp[] {
    return [...this.ops].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  pendingCount(): number {
    return this.ops.filter((op) => op.status !== 'FAILED').length;
  }

  failed(): SyncOp[] {
    return this.ops.filter((op) => op.status === 'FAILED');
  }

  find(entityType: string, entityId: string): SyncOp | undefined {
    return this.ops.find((op) => op.entityType === entityType && op.entityId === entityId);
  }

  async enqueue(op: SyncOp): Promise<void> {
    if (!this.loaded) await this.load();
    const existing = this.ops.find((candidate) => candidate.opId === op.opId);
    if (existing) return; // idempotent
    // Collapse older, not-yet-pushed ops for the same record.
    this.ops = this.ops.filter(
      (candidate) => !(candidate.entityType === op.entityType && candidate.entityId === op.entityId),
    );
    this.ops.push(op);
    await this.persist();
  }

  async enqueueMany(newOps: SyncOp[]): Promise<void> {
    if (!this.loaded) await this.load();
    if (newOps.length === 0) return;
    const incomingSet = new Set(newOps.map((op) => `${op.entityType}:${op.entityId}`));
    const incomingOpIds = new Set(newOps.map((op) => op.opId));
    this.ops = this.ops.filter(
      (candidate) =>
        !incomingSet.has(`${candidate.entityType}:${candidate.entityId}`) &&
        !incomingOpIds.has(candidate.opId),
    );
    this.ops.push(...newOps);
    await this.persist();
  }

  async markAttempt(
    opId: string,
    update: Partial<Pick<SyncOp, 'attempts' | 'lastError' | 'status' | 'nextAttemptAt'>>,
  ): Promise<void> {
    const index = this.ops.findIndex((op) => op.opId === opId);
    if (index < 0) return;
    const current = this.ops[index]!;
    this.ops[index] = {
      ...current,
      ...update,
    };
    await this.persist();
  }

  async remove(opId: string): Promise<void> {
    const before = this.ops.length;
    this.ops = this.ops.filter((op) => op.opId !== opId);
    if (this.ops.length !== before) await this.persist();
  }

  async removeFor(entityType: string, entityId: string): Promise<void> {
    const before = this.ops.length;
    this.ops = this.ops.filter(
      (op) => !(op.entityType === entityType && op.entityId === entityId),
    );
    if (this.ops.length !== before) await this.persist();
  }

  async clear(): Promise<void> {
    this.ops = [];
    await this.persist();
  }

  async replace(ops: SyncOp[]): Promise<void> {
    this.ops = [...ops];
    this.loaded = true;
    await this.persist();
  }

  /**
   * Re-enqueues any record whose revision is ahead of its confirmed synced
   * revision. Called after boot and after a failed journal write.
   */
  async rebuildFrom(
    candidates: { entityType: string; entityId: string; op: SyncOp }[],
  ): Promise<number> {
    if (!this.loaded) await this.load();
    const tracked = new Set(this.ops.map((op) => `${op.entityType}:${op.entityId}`));
    let added = 0;
    for (const candidate of candidates) {
      if (tracked.has(`${candidate.entityType}:${candidate.entityId}`)) continue;
      this.ops.push(candidate.op);
      tracked.add(`${candidate.entityType}:${candidate.entityId}`);
      added += 1;
    }
    if (added > 0) await this.persist();
    return added;
  }

  private persist(): Promise<void> {
    // Serialise writes so two rapid mutations cannot interleave.
    this.writeChain = this.writeChain.then(async () => {
      const sealed = await sealJson(AAD, { v: 1, ops: this.ops } satisfies OutboxFile);
      await this.store.writeText(OUTBOX_PATH, sealed);
    });
    return this.writeChain;
  }
}

export function createSyncOp(input: {
  entityType: string;
  entityId: string;
  baseRevision: number;
  payload: string;
  action: 'UPSERT' | 'DELETE';
  opId: string;
}): SyncOp {
  return {
    opId: input.opId,
    entityType: input.entityType,
    entityId: input.entityId,
    baseRevision: input.baseRevision,
    payload: input.payload,
    action: input.action,
    createdAt: nowIso(),
    attempts: 0,
    lastError: '',
    status: 'PENDING',
    nextAttemptAt: null,
  };
}
