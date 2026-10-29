import { schoolClass, type ClassAssessmentPeriod } from '@/types/domain';
import type { SchoolDatabase } from '@/services/db/database';
import { permissionsForRole } from '@/types/permissions';
import { nowIso, cambodiaToday } from '@/lib/date';
import { PermissionError, AppError } from '@/services/db/errors';

export function canConfigureClass(db: SchoolDatabase, classId: string): boolean {
  if (db.actor?.role === 'ADMIN') return true;
  if (
    db.actor?.role !== 'TEACHER' ||
    !permissionsForRole(db.actor.role, db.actor.permissions).has('GRADE_MANAGE')
  )
    return false;
  const teacher = db.currentTeacherProfile();
  const cls = db.read('classes', classId);
  if (!teacher || !cls || cls.deleted) return false;
  const assignments = db
    .list('homeroomAssignments')
    .filter(
      (item) =>
        !item.deleted && item.classId === classId && item.academicYearId === cls.academicYearId,
    );
  return assignments.length
    ? assignments.some(
        (item) =>
          item.teacherId === teacher.id &&
          item.startDate <= cambodiaToday() &&
          (!item.endDate || item.endDate >= cambodiaToday()),
      )
    : cls.homeroomTeacherId === teacher.id;
}

export async function saveClassAssessmentPeriods(
  db: SchoolDatabase,
  classId: string,
  periods: ClassAssessmentPeriod[],
): Promise<void> {
  if (!canConfigureClass(db, classId)) throw new PermissionError('HOMEROOM_CLASS_CONFIGURE');
  const current = db.read('classes', classId);
  if (!current || current.deleted) throw new AppError('Class not found.', 'NOT_FOUND');
  const record = schoolClass.parse({
    ...current,
    assessmentPeriods: periods,
    revision: current.revision + 1,
    updatedAt: nowIso(),
    updatedBy: db.actor!.id,
    lastDeviceId: db.deviceId,
  });
  await db.commit('classes', record, 'update', { previous: current, enqueue: true });
}
