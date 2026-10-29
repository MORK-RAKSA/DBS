import { describe, expect, it } from 'vitest';
import { createClass, createTestWorkspace } from './helpers';
import { emptyAddress } from '@/data/cambodia';

async function prepare() {
  const workspace = await createTestWorkspace();
  const { db, yearId } = workspace;
  const cls = await createClass(db, yearId);
  const subject = db.list('subjects').find((item) => item.gradeNumbers.includes(cls.gradeNumber))!;
  const teacher = await db.repos.teachers.create({
    teacherCode: 'T-1',
    subjectIds: [subject.id],
    khmerName: 'Teacher',
    gender: 'FEMALE',
    joiningDate: '2026-01-01',
    address: emptyAddress(),
  });
  const assignment = await db.repos.teachingAssignments.create({
    teacherId: teacher.id,
    subjectId: subject.id,
    classId: cls.id,
    academicYearId: yearId,
    startDate: '2026-01-05',
    endDate: null,
    notes: '',
  });
  return { ...workspace, cls, subject, teacher, assignment };
}

describe('assignment deletion', () => {
  it('hides active and ended teaching assignments while retaining recoverable records', async () => {
    const { db, assignment } = await prepare();
    await db.repos.teachingAssignments.remove(assignment.id, assignment.revision);
    expect(db.repos.teachingAssignments.all()).toHaveLength(0);
    expect(db.read('teachingAssignments', assignment.id)).toMatchObject({
      deleted: true,
      teacherId: assignment.teacherId,
    });
    await db.repos.teachingAssignments.restore(assignment.id);
    expect(db.repos.teachingAssignments.all()).toHaveLength(1);
    const ended = await db.repos.teachingAssignments.update(assignment.id, {
      endDate: '2026-01-10',
    });
    await db.repos.teachingAssignments.remove(ended.id, ended.revision);
    expect(db.read('teachingAssignments', assignment.id)).toMatchObject({
      deleted: true,
      endDate: '2026-01-10',
    });
  });
  it('keeps scheduled lessons when their assignment is removed', async () => {
    const { db, yearId, cls, subject, teacher, assignment } = await prepare();
    const period = db.school()!.periods.find((item) => !item.isBreak)!;
    const lesson = await db.repos.scheduleEntries.create({
      academicYearId: yearId,
      classId: cls.id,
      teacherId: teacher.id,
      subjectId: subject.id,
      periodId: period.id,
      dayOfWeek: 1,
    });
    await db.repos.teachingAssignments.remove(assignment.id);
    expect(db.repos.scheduleEntries.get(lesson.id)?.deleted).toBe(false);
  });
  it('allows deletion of historical records after a referenced subject has been archived', async () => {
    const { db, subject, assignment } = await prepare();
    await db.repos.subjects.remove(subject.id);
    await expect(db.repos.teachingAssignments.remove(assignment.id)).resolves.toBeUndefined();
    await expect(db.repos.teachingAssignments.restore(assignment.id)).rejects.toThrow(
      'subject no longer exists',
    );
  });
  it('supports homeroom deletion and enforces management permission', async () => {
    const { db, yearId, cls, teacher, actor, assignment } = await prepare();
    const homeroom = await db.repos.homeroomAssignments.create({
      teacherId: teacher.id,
      classId: cls.id,
      academicYearId: yearId,
      startDate: '2026-01-05',
      endDate: null,
    });
    db.actor = { ...actor, role: 'STAFF', permissions: ['ASSIGNMENT_VIEW'] };
    await expect(db.repos.teachingAssignments.remove(assignment.id)).rejects.toThrow(
      'ASSIGNMENT_MANAGE',
    );
    await expect(db.repos.homeroomAssignments.remove(homeroom.id)).rejects.toThrow(
      'ASSIGNMENT_MANAGE',
    );
    db.actor = actor;
    await db.repos.homeroomAssignments.remove(homeroom.id);
    expect(db.repos.homeroomAssignments.all()).toHaveLength(0);
    await db.repos.homeroomAssignments.restore(homeroom.id);
    expect(db.repos.homeroomAssignments.get(homeroom.id)?.deleted).toBe(false);
  });
});
