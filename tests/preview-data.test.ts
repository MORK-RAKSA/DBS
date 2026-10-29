import { describe, expect, it } from 'vitest';
import { createTestWorkspace, createStudent } from './helpers';
import {
  readPreviewManifest,
  removePreviewData,
  seedPreviewData,
} from '@/services/auth/preview-data';
import { SchoolDatabase } from '@/services/db/database';
import { nextTeacherCode } from '@/services/teacher-code';

describe('preview data lifecycle', () => {
  it('seeds a full preview once and removes only its own records', async () => {
    const { db, store } = await createTestWorkspace({ start: '2026-01-01', end: '2026-12-31' });
    const realStudent = await createStudent(db, { studentCode: 'REAL-01' });
    await seedPreviewData(db);
    const manifest = await readPreviewManifest(db);
    expect(manifest?.state).toBe('active');
    for (const collection of [
      'students',
      'teachers',
      'staff',
      'classes',
      'studentEnrollments',
      'guardians',
      'studentGuardians',
      'attendance',
      'examinationScores',
      'scheduleEntries',
      'teachingAssignments',
      'homeroomAssignments',
      'calendarEvents',
      'sickReports',
      'leaveRequests',
      'users',
      'files',
    ] as const)
      expect(db.repos[collection].all().length, collection).toBeGreaterThan(0);
    const count = manifest!.records.length;
    expect(
      db.outbox.all().some((op) => manifest!.records.some((item) => item.id === op.entityId)),
    ).toBe(false);
    await seedPreviewData(db);
    expect((await readPreviewManifest(db))?.records).toHaveLength(count);
    const reopened = new SchoolDatabase('reopened-preview', store);
    await reopened.init(store);
    reopened.actor = db.actor;
    expect(
      reopened.outbox.all().some((op) => manifest!.records.some((item) => item.id === op.entityId)),
    ).toBe(false);
    const caches = reopened
      .list('files')
      .filter((file) => file.previewBatchId)
      .map((file) => file.localCacheKey!);
    await removePreviewData(reopened);
    for (const cache of caches) expect(await store.exists(cache)).toBe(false);
    await db.init(store);
    expect((await readPreviewManifest(db))?.state).toBe('removed');
    expect(db.repos.students.all()).toEqual([realStudent]);
    expect(db.repos.teachers.all()).toHaveLength(0);
    expect(db.repos.users.all()).toHaveLength(1);
  });

  it('refuses cleanup when a non-preview record depends on a preview class', async () => {
    const { db, yearId } = await createTestWorkspace({ start: '2026-01-01', end: '2026-12-31' });
    const real = await createStudent(db, { studentCode: 'REAL-DEPENDENCY' });
    await seedPreviewData(db);
    const cls = db.list('classes').find((item) => item.previewBatchId)!;
    await db.repos.studentEnrollments.create({
      studentId: real.id,
      academicYearId: yearId,
      gradeNumber: cls.gradeNumber,
      classId: cls.id,
      enrolledAt: '2026-01-05',
      status: 'ACTIVE',
    });
    await expect(removePreviewData(db)).rejects.toThrow(/references preview data/i);
    expect(db.read('classes', cls.id)?.deleted).toBe(false);
    expect(db.read('students', real.id)?.deleted).toBe(false);
  });

  it('allocates a teacher code above existing and archived codes', () => {
    expect(
      nextTeacherCode([
        { teacherCode: 'T-0001' },
        { teacherCode: 'T-0003' },
        { teacherCode: 'DEMO-T001' },
      ]),
    ).toBe('T-0004');
    expect(nextTeacherCode([])).toBe('T-0001');
  });
});
