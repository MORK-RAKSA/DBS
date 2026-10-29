import type {
  Attendance,
  CalendarEvent,
  SchoolClass,
  SchoolProfile,
  StudentEnrollment,
} from '@/types/domain';
import { isExpectedSchoolDay } from '@/services/db/rules';

/** One class-register entry per student, for one year/date/session. Lesson entries
 * are deliberately excluded: the dashboard describes the class register. */
export function summarizeRegister(input: {
  date: string;
  yearId: string;
  sessionId: string;
  classes: SchoolClass[];
  enrollments: StudentEnrollment[];
  attendance: Attendance[];
  school: SchoolProfile | null;
  events: CalendarEvent[];
}) {
  const { date, yearId, sessionId, classes, enrollments, attendance, school, events } = input;
  const classMap = new Map(classes.map((item) => [item.id, item]));
  const roster = enrollments.filter(
    (item) =>
      !item.deleted &&
      item.academicYearId === yearId &&
      item.classId &&
      classMap.has(item.classId) &&
      item.enrolledAt <= date &&
      (!item.endedAt || item.endedAt >= date),
  );
  const expectedClasses = new Set(
    classes
      .filter((item) =>
        isExpectedSchoolDay(date, school, events, {
          classIds: [item.id],
          gradeNumber: item.gradeNumber,
        }),
      )
      .map((item) => item.id),
  );
  const expected = new Map(
    roster
      .filter((item) => expectedClasses.has(item.classId!))
      .map((item) => [item.studentId, item]),
  );
  const latest = new Map<string, Attendance>();
  for (const record of attendance) {
    if (
      record.deleted ||
      record.academicYearId !== yearId ||
      record.date !== date ||
      record.sessionId !== sessionId ||
      record.periodId !== null ||
      expected.get(record.studentId)?.classId !== record.classId
    )
      continue;
    const previous = latest.get(record.studentId);
    if (
      !previous ||
      record.updatedAt > previous.updatedAt ||
      (record.updatedAt === previous.updatedAt && record.revision > previous.revision)
    )
      latest.set(record.studentId, record);
  }
  const count = (status: Attendance['status']) =>
    [...latest.values()].filter((record) => record.status === status).length;
  const present = count('PRESENT');
  const late = count('LATE');
  const recorded = latest.size;
  return {
    enrolled: new Set(roster.map((item) => item.studentId)).size,
    expected: expected.size,
    recorded,
    present,
    late,
    absent: count('ABSENT'),
    sick: count('SICK'),
    excused: count('EXCUSED_LEAVE'),
    missing: Math.max(0, expected.size - recorded),
    rate: recorded ? Math.round(((present + late) / recorded) * 1000) / 10 : null,
    classes: classes.map((schoolClass) => {
      const members = roster.filter((item) => item.classId === schoolClass.id);
      const total = new Set(members.map((item) => item.studentId)).size;
      const done = new Set(
        members.filter((item) => latest.has(item.studentId)).map((item) => item.studentId),
      ).size;
      const schoolDay = expectedClasses.has(schoolClass.id);
      return {
        schoolClass,
        total,
        done,
        schoolDay,
        complete: schoolDay && total > 0 && done === total,
      };
    }),
  };
}
