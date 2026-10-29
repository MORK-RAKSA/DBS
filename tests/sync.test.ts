import { describe, expect, it } from 'vitest';
import { createStudent, createTestWorkspace } from './helpers';
import { SchoolDatabase } from '@/services/db/database';
import { LocalDriveClient } from '@/services/google-drive/local-drive';
import { SyncEngine } from '@/services/sync/engine';
import { mergeRecords, applyFieldChoices } from '@/services/sync/merge';
import { createBackup, restoreBackup } from '@/services/backup';
import { createMemoryStore } from '@/services/storage';
import type { AnyRecord } from '@/types/domain';

function baseRecord(overrides: Partial<AnyRecord> = {}): AnyRecord {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    schemaVersion: 1,
    revision: 2,
    syncedRevision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    createdBy: 'admin',
    updatedBy: 'admin',
    deleted: false,
    deletedAt: null,
    lastDeviceId: 'device-a',
    khmerName: 'សុខ សុភា',
    englishName: 'Sok Sophea',
    address: { street: 'Street 1', extra: '' },
    ...overrides,
  } as AnyRecord;
}

describe('three-way merge', () => {
  it('preserves edits to different fields from two devices', () => {
    const base = baseRecord();
    const local = { ...base, englishName: 'Name from A', revision: 3 };
    const remote = { ...base, address: { street: 'Street 2', extra: '' }, revision: 3, lastDeviceId: 'device-b' };
    const result = mergeRecords(local as AnyRecord, remote as AnyRecord, base, { id: 'actor' });
    expect(result.status).toBe('merged');
    expect(result.record.englishName).toBe('Name from A');
    expect((result.record.address as { street: string }).street).toBe('Street 2');
    expect(result.record.revision).toBe(4);
  });

  it('flags overlapping edits instead of overwriting them', () => {
    const base = baseRecord();
    const local = { ...base, englishName: 'Name from A', revision: 3 };
    const remote = { ...base, englishName: 'Name from B', revision: 3, lastDeviceId: 'device-b' };
    const result = mergeRecords(local as AnyRecord, remote as AnyRecord, base, { id: 'actor' });
    expect(result.status).toBe('conflict');
    expect(result.conflicts).toEqual([
      expect.objectContaining({ field: 'englishName', localValue: 'Name from A', remoteValue: 'Name from B' }),
    ]);
    expect(result.record.revision).toBe(local.revision);
  });

  it('treats delete-vs-edit as a conflict', () => {
    const base = baseRecord();
    const local = { ...base, deleted: true, deletedAt: '2026-01-03T00:00:00.000Z', revision: 3 };
    const remote = { ...base, englishName: 'Edited remotely', revision: 3, lastDeviceId: 'device-b' };
    const result = mergeRecords(local as AnyRecord, remote as AnyRecord, base, { id: 'actor' });
    expect(result.status).toBe('conflict');
    expect(result.conflicts.some((field) => field.field === 'deleted')).toBe(true);
  });

  it('applies per-field conflict choices deterministically', () => {
    const local = baseRecord({ englishName: 'Local' });
    const remote = baseRecord({ englishName: 'Remote', lastDeviceId: 'device-b', revision: 3 });
    const chosen = applyFieldChoices(local, remote, { englishName: 'REMOTE' }, { id: 'actor' });
    expect(chosen.englishName).toBe('Remote');
    expect(chosen.revision).toBe(4);
  });
});

describe('offline queue and Drive synchronization', () => {
  it('keeps writes durable while offline, then pushes them when a connection exists', async () => {
    const { db, store } = await createTestWorkspace();
    const student = await createStudent(db, { studentCode: 'TST-SYNC-1' });
    expect(student.syncedRevision).toBe(0);
    expect(db.outbox.pendingCount()).toBeGreaterThan(0);

    const drive = new LocalDriveClient(store);
    const engine = new SyncEngine(db, drive);
    const result = await engine.sync();
    expect(result.errors).toHaveLength(0);
    expect(result.pushed).toBeGreaterThan(0);
    expect(db.outbox.pendingCount()).toBe(0);

    const updated = db.list('students').find((item) => item.id === student.id)!;
    expect(updated.syncedRevision).toBe(updated.revision);
    expect(db.syncState.lastSyncAt).not.toBeNull();

    const remote = await drive.readByName('entities/students', `${student.id}.json`);
    expect(remote).toBeTruthy();
    // Drive only ever sees ciphertext, never the plaintext Khmer name.
    expect(remote).not.toContain('សុខ សុភា');
    const parsed = JSON.parse(remote!) as { cipher?: { data?: string } };
    expect(parsed.cipher?.data).toBeTruthy();
  });

  it('recovers the record and pending operation after an application restart', async () => {
    const { db, store, actor } = await createTestWorkspace();
    const student = await createStudent(db, { studentCode: 'TST-SYNC-2' });

    const restarted = new SchoolDatabase('device-test-a', store);
    await restarted.init(store);
    restarted.actor = actor;

    const restored = restarted.list('students').find((item) => item.id === student.id);
    expect(restored?.studentCode).toBe('TST-SYNC-2');
    expect(
      restarted.outbox.all().some((op) => op.entityId === student.id && op.status !== 'FAILED'),
    ).toBe(true);
  });

  it('retries failed operations and never loses a record when an upload fails', async () => {
    const { db, store } = await createTestWorkspace();
    const student = await createStudent(db, { studentCode: 'TST-SYNC-3' });
    const drive = new LocalDriveClient(store);

    // Simulate the engine's failure bookkeeping.
    const op = db.outbox.find('students', student.id)!;
    await db.outbox.markAttempt(op.opId, {
      attempts: 1,
      status: 'FAILED',
      lastError: 'network timeout',
      nextAttemptAt: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(db.outbox.failed()).toHaveLength(1);

    // A retryable operation is re-armed without touching the local record.
    await db.outbox.markAttempt(op.opId, { status: 'PENDING', attempts: 0, nextAttemptAt: null, lastError: '' });
    expect(db.outbox.failed()).toHaveLength(0);
    expect(db.list('students').some((item) => item.id === student.id)).toBe(true);

    const engine = new SyncEngine(db, drive);
    await engine.sync();
    expect(db.outbox.pendingCount()).toBe(0);
    expect(await drive.readByName('entities/students', `${student.id}.json`)).toBeTruthy();
  });

  it('is idempotent when a sync request is repeated', async () => {
    const { db, store } = await createTestWorkspace();
    const student = await createStudent(db, { studentCode: 'TST-SYNC-4' });
    const drive = new LocalDriveClient(store);
    const engine = new SyncEngine(db, drive);
    const first = await engine.sync();
    const second = await engine.sync();
    expect(first.pushed).toBeGreaterThan(0);
    expect(second.pushed).toBe(0);
    expect(db.list('students').filter((item) => item.id === student.id)).toHaveLength(1);
    expect(await drive.names('entities/students')).toEqual([`${student.id}.json`]);
  });
});

describe('multi-device edits', () => {
  async function twoDevices() {
    const a = await createTestWorkspace();
    const drive = new LocalDriveClient(a.store);
    const engineA = new SyncEngine(a.db, drive);
    await engineA.sync();

    const student = await createStudent(a.db, { studentCode: 'TST-MULTI' });
    await engineA.sync();

    const archive = (await createBackup(a.store, { appVersion: 'test', deviceId: a.actor.id })).archive;
    const storeB = createMemoryStore();
    await restoreBackup(storeB, archive);
    const dbB = new SchoolDatabase('device-test-b', storeB);
    await dbB.init(storeB);
    dbB.actor = a.actor;
    const engineB = new SyncEngine(dbB, drive);
    await engineB.sync();

    return { a, b: { db: dbB, engine: engineB }, drive, studentId: student.id, engineA };
  }

  it('merges different-field edits made offline on two devices', async () => {
    const { a, b, studentId, engineA } = await twoDevices();
    await a.db.repos.students.update(studentId, { englishName: 'Name A' });
    await b.db.repos.students.update(studentId, { placeOfBirth: 'Battambang' });

    await engineA.sync();
    await b.engine.sync();

    const merged = b.db.list('students').find((item) => item.id === studentId)!;
    expect(merged.englishName).toBe('Name A');
    expect(merged.placeOfBirth).toBe('Battambang');
  });

  it('keeps both values and records a conflict when the same field changes', async () => {
    const { a, b, studentId, engineA } = await twoDevices();
    await a.db.repos.students.update(studentId, { englishName: 'Name from A' });
    await b.db.repos.students.update(studentId, { englishName: 'Name from B' });

    await engineA.sync();
    const result = await b.engine.sync();
    expect(result.errors).toHaveLength(0);
    const conflicts = b.db.conflicts.filter((conflict) => !conflict.resolvedAt);
    expect(conflicts.length).toBeGreaterThan(0);
    expect(conflicts[0]?.fields.some((field) => field.field === 'englishName')).toBe(true);
    expect(b.db.list('students').find((item) => item.id === studentId)?.englishName).toBe('Name from B');
  });
});
