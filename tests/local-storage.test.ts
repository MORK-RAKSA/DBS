import { afterEach, expect, it, vi } from 'vitest';
import { createBackup, restoreBackup } from '@/services/backup';
import { createVault, lockVault, sealRecord, unlockVaultWithPassphrase, VAULT_PATH } from '@/services/crypto/vault';
import { SchoolDatabase, recordPath } from '@/services/db/database';
import { readFileBytes, uploadFile } from '@/services/files/file-service';
import { autoInitializeDefaultWorkspace, getDb, setRuntimeDbForTesting } from '@/services/runtime';
import { createMemoryStore } from '@/services/storage';
import { createStudent, createTestWorkspace } from './helpers';

afterEach(() => {
  setRuntimeDbForTesting(null);
  lockVault();
  vi.unstubAllGlobals();
});

it('persists school records and encrypted attachments without creating a sync queue', async () => {
  const fetch = vi.fn().mockRejectedValue(new Error('Network unavailable'));
  vi.stubGlobal('fetch', fetch);
  const { db, store, actor } = await createTestWorkspace();
  setRuntimeDbForTesting(db);

  const student = await createStudent(db);
  const bytes = new TextEncoder().encode('test attachment');
  const file = new File([bytes], 'student.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  const attachment = await uploadFile({ file, ownerType: 'students', ownerId: student.id });

  expect(attachment.status).toBe('LOCAL');
  expect(await store.readText(attachment.localCacheKey!)).not.toContain('test attachment');
  expect(await store.exists('meta/outbox.json')).toBe(false);
  await store.writeText('meta/outbox.json', 'obsolete sync metadata');

  const { archive } = await createBackup(store, { appVersion: '1.0.0', deviceId: db.deviceId });
  const restoredStore = createMemoryStore();
  await restoreBackup(restoredStore, archive);
  const reopened = new SchoolDatabase(db.deviceId, restoredStore);
  await reopened.init(restoredStore);
  reopened.actor = actor;
  setRuntimeDbForTesting(reopened);

  expect(reopened.repos.students.all().some((item) => item.id === student.id)).toBe(true);
  const restoredAttachment = reopened.repos.files.all().find((item) => item.id === attachment.id);
  expect(restoredAttachment).toBeDefined();
  expect(new TextDecoder().decode((await readFileBytes(restoredAttachment!)) ?? undefined)).toBe(
    new TextDecoder().decode(bytes),
  );
  expect(await restoredStore.exists('meta/outbox.json')).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

it('reopens a pre-zoom encrypted workspace in place and applies defaults without rewriting it', async () => {
  const { db, store, schoolId, adminUserId, yearId } = await createTestWorkspace();
  const student = await createStudent(db);
  const { zoomPercent: _zoomPercent, ...oldSettings } = db.settings()!;
  const path = recordPath('settings', oldSettings.id);
  const encryptedSettings = JSON.stringify(await sealRecord('settings', oldSettings));
  await store.writeText(path, encryptedSettings);
  const studentPath = recordPath('students', student.id);
  const encryptedStudent = await store.readText(studentPath);
  lockVault();
  await unlockVaultWithPassphrase(store, 'correct horse battery');

  await autoInitializeDefaultWorkspace(store);

  expect(getDb().school()?.id).toBe(schoolId);
  expect(getDb().settings()?.zoomPercent).toBe(100);
  expect(getDb().read('academicYears', yearId)?.id).toBe(yearId);
  expect(getDb().read('users', adminUserId)?.id).toBe(adminUserId);
  expect(getDb().read('students', student.id)).toEqual(student);
  expect(await store.readText(path)).toBe(encryptedSettings);
  expect(await store.readText(studentPath)).toBe(encryptedStudent);
});

it('protects existing records when vault metadata is missing', async () => {
  const { db, store } = await createTestWorkspace();
  const student = await createStudent(db);
  const path = recordPath('students', student.id);
  const previous = await store.readText(path);
  await store.remove(VAULT_PATH);
  lockVault();

  await expect(createVault(store, 'new vault passphrase')).rejects.toThrow('original vault');
  expect(await store.exists(VAULT_PATH)).toBe(false);
  expect(await store.readText(path)).toBe(previous);
});

it('does not seed a replacement school over an unreadable school profile', async () => {
  const { db, store, schoolId } = await createTestWorkspace();
  const student = await createStudent(db);
  const path = recordPath('school', schoolId);
  await store.writeText(path, '');

  await expect(autoInitializeDefaultWorkspace(store)).rejects.toThrow('existing school profile');
  expect(await store.list('records/school')).toEqual([path]);
  expect(await store.exists(recordPath('students', student.id))).toBe(true);
});
