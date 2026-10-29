import { describe, expect, it } from 'vitest';
import { createTestWorkspace } from './helpers';
import { emptyAddress } from '@/data/cambodia';
import { DEFAULT_TEACHER_PERMISSIONS } from '@/types/permissions';

async function teacherWorkspace() {
  const { db, yearId } = await createTestWorkspace();
  const teacher = await db.repos.teachers.create({
    teacherCode: 'T-1',
    khmerName: 'Teacher',
    gender: 'FEMALE',
    joiningDate: '2026-01-01',
    email: 'teacher@example.com',
    address: emptyAddress('test'),
  });
  const user = await db.repos.users.create({
    email: 'teacher@example.com',
    displayName: 'Teacher',
    role: 'TEACHER',
    permissions: DEFAULT_TEACHER_PERMISSIONS,
    teacherId: teacher.id,
    status: 'ACTIVE',
  });
  db.actor = {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    permissions: user.permissions,
  };
  return { db, yearId, teacher };
}

describe('teacher dashboard context', () => {
  it('resolves the linked profile without granting access to the teacher directory', async () => {
    const { db, teacher } = await teacherWorkspace();
    expect(db.currentTeacherProfile()?.id).toBe(teacher.id);
    expect(() => db.repos.teachers.all()).toThrow();
    expect(db.repos.academicYears.all()).toHaveLength(1);
    db.actor = { ...db.actor!, id: 'unlinked', email: 'other@example.com' };
    expect(db.currentTeacherProfile()).toBeNull();
    db.actor = { ...db.actor!, role: 'STAFF' };
    expect(db.currentTeacherProfile()).toBeNull();
  });

  it('uses the same default role permissions in the repository and interface', async () => {
    const { db } = await teacherWorkspace();
    db.actor = { ...db.actor!, permissions: [] };
    expect(db.repos.studentEnrollments.can('view')).toBe(true);
    expect(db.repos.academicYears.all()).toHaveLength(1);
    expect(db.repos.students.can('create')).toBe(false);
    expect(db.repos.teachers.can('view')).toBe(false);
  });
});
