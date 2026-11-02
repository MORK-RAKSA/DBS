import { enumerateDates } from '@/lib/date';
import { isExpectedSchoolDay } from '@/services/db/rules';
import type { SchoolDatabase } from '@/services/db/database';
import type { EntityOf } from '@/types/domain';

/**
 * Approved leave and sick reports update attendance only where it is safe:
 *  - school days only (holidays/weekly days off are skipped)
 *  - never overwrite a conflicting recorded absence reason
 *  - link the created records back to the report
 */
export interface IntegrationResult {
  written: number;
  skipped: number;
  errors: string[];
}

export async function applySickReportAttendance(
  db: SchoolDatabase,
  report: EntityOf<'sickReports'>,
): Promise<IntegrationResult> {
  const school = db.school();
  const events = db.list('calendarEvents');
  const student = db.list('students').find((item) => item.id === report.studentId);
  const activeEnrollments = db
    .list('studentEnrollments')
    .filter((item) => item.studentId === report.studentId && item.status === 'ACTIVE' && item.classId);
  const enrollment =
    activeEnrollments.find((item) => item.academicYearId === school?.currentAcademicYearId) ??
    activeEnrollments[0];
  if (!school || !student || !enrollment?.classId) {
    return { written: 0, skipped: 0, errors: ['No active class enrollment for this student.'] };
  }
  const schoolClass = db.list('classes').find((item) => item.id === enrollment.classId);
  if (!schoolClass) return { written: 0, skipped: 0, errors: ['Class not found.'] };

  const attendance = db.list('attendance');

  // Clean up any previously linked attendance records that fall outside the new date range or student
  const previouslyLinked = attendance.filter(
    (item) => item.sickReportId === report.id && !item.deleted,
  );
  for (const prev of previouslyLinked) {
    if (
      prev.studentId !== report.studentId ||
      prev.date < report.startDate ||
      prev.date > report.endDate
    ) {
      try {
        await db.repos.attendance.remove(prev.id);
      } catch {
        // ignore
      }
    }
  }

  let written = 0;
  let skipped = 0;
  const errors: string[] = [];
  const dates = enumerateDates(report.startDate, report.endDate);
  for (const date of dates) {
    if (
      !isExpectedSchoolDay(date, school, events, {
        classIds: [schoolClass.id],
        gradeNumber: schoolClass.gradeNumber,
      })
    ) {
      skipped += 1;
      continue;
    }
    const existing = attendance.find(
      (item) =>
        item.studentId === report.studentId &&
        item.date === date &&
        item.sessionId === school.attendanceSessions[0]?.id &&
        item.periodId === null,
    );
    try {
      if (!existing) {
        await db.repos.attendance.create({
          studentId: report.studentId,
          classId: schoolClass.id,
          academicYearId: enrollment.academicYearId,
          date,
          sessionId: school.attendanceSessions[0]?.id ?? 'morning',
          periodId: null,
          status: 'SICK',
          reason: report.reason,
          authorizationDetails: '',
          note: 'Created from an approved sick report.',
          sickReportId: report.id,
          leaveRequestId: null,
        });
        written += 1;
      } else if (existing.sickReportId === report.id) {
        if (existing.status !== 'SICK' || existing.reason !== report.reason) {
          await db.repos.attendance.update(existing.id, {
            status: 'SICK',
            reason: report.reason,
            sickReportId: report.id,
          });
          written += 1;
        } else {
          skipped += 1;
        }
      } else if (existing.status === 'PRESENT' || existing.status === 'LATE') {
        await db.repos.attendance.update(existing.id, {
          status: 'SICK',
          reason: report.reason,
          sickReportId: report.id,
        });
        written += 1;
      } else {
        skipped += 1;
      }
    } catch (error) {
      errors.push(`${date}: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  return { written, skipped, errors };
}

export async function applyLeaveAttendance(
  db: SchoolDatabase,
  request: EntityOf<'leaveRequests'>,
): Promise<IntegrationResult> {
  const school = db.school();
  if (!school) return { written: 0, skipped: 0, errors: ['School profile missing.'] };
  const events = db.list('calendarEvents');
  const enrollment = db
    .list('studentEnrollments')
    .find(
      (item) =>
        item.studentId === request.studentId &&
        item.status === 'ACTIVE' &&
        item.classId &&
        item.academicYearId === school.currentAcademicYearId,
    ) ?? db
    .list('studentEnrollments')
    .find((item) => item.studentId === request.studentId && item.status === 'ACTIVE' && item.classId);
  if (!enrollment?.classId) {
    return { written: 0, skipped: 0, errors: ['No active class enrollment for this student.'] };
  }
  const schoolClass = db.list('classes').find((item) => item.id === enrollment.classId);
  if (!schoolClass) return { written: 0, skipped: 0, errors: ['Class not found.'] };
  const attendance = db.list('attendance');

  // Clean up any previously linked attendance records that fall outside the new date range or student
  const previouslyLinked = attendance.filter(
    (item) => item.leaveRequestId === request.id && !item.deleted,
  );
  for (const prev of previouslyLinked) {
    if (
      prev.studentId !== request.studentId ||
      prev.date < request.startDate ||
      prev.date > request.endDate
    ) {
      try {
        await db.repos.attendance.remove(prev.id);
      } catch {
        // ignore
      }
    }
  }

  let written = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const date of enumerateDates(request.startDate, request.endDate)) {
    if (
      !isExpectedSchoolDay(date, school, events, {
        classIds: [schoolClass.id],
        gradeNumber: schoolClass.gradeNumber,
      })
    ) {
      skipped += 1;
      continue;
    }
    const existing = attendance.find(
      (item) =>
        item.studentId === request.studentId &&
        item.date === date &&
        item.sessionId === school.attendanceSessions[0]?.id &&
        item.periodId === null,
    );
    try {
      if (!existing) {
        await db.repos.attendance.create({
          studentId: request.studentId,
          classId: schoolClass.id,
          academicYearId: enrollment.academicYearId,
          date,
          sessionId: school.attendanceSessions[0]?.id ?? 'morning',
          periodId: null,
          status: 'EXCUSED_LEAVE',
          reason: request.reason,
          authorizationDetails: `${request.guardianName || 'Guardian'} · ${request.guardianPhone || '—'}`,
          note: 'Created from an approved leave request.',
          sickReportId: null,
          leaveRequestId: request.id,
        });
        written += 1;
      } else if (existing.leaveRequestId === request.id) {
        skipped += 1;
      } else if (existing.status === 'PRESENT' || existing.status === 'LATE') {
        await db.repos.attendance.update(existing.id, {
          status: 'EXCUSED_LEAVE',
          reason: request.reason,
          authorizationDetails: `${request.guardianName || 'Guardian'} · ${request.guardianPhone || '—'}`,
          leaveRequestId: request.id,
        });
        written += 1;
      } else {
        skipped += 1;
      }
    } catch (error) {
      errors.push(`${date}: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  return { written, skipped, errors };
}

export async function revertLeaveAttendance(
  db: SchoolDatabase,
  requestId: string,
): Promise<number> {
  const linked = db.list('attendance').filter((item) => item.leaveRequestId === requestId);
  let removed = 0;
  for (const record of linked) {
    await db.repos.attendance.remove(record.id);
    removed += 1;
  }
  return removed;
}
