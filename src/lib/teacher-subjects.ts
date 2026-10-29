import type { Teacher } from '@/types/domain';
/** A historical assignment must never expand the teacher's configured subjects. */
export function teacherHasSubject(
  teacher: Pick<Teacher, 'subjectIds'> | null | undefined,
  subjectId: string | null | undefined,
): boolean {
  return Boolean(teacher && subjectId && teacher.subjectIds.includes(subjectId));
}
