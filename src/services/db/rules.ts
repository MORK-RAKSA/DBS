import { teacherHasSubject } from '@/lib/teacher-subjects';
import { scheduleSpan, lessonSpansOverlap } from '@/lib/schedule-span';
import { dateRangesOverlap, isoWeekday, isValidDateOnly } from '@/lib/date';
import { CLASS_LETTERS } from '@/lib/constants';
import { RuleViolationError } from './errors';
import type {
  AcademicYear,
  Attendance,
  CalendarEvent,
  CollectionName,
  EntityOf,
  SchoolProfile,
  Student,
} from '@/types/domain';

export interface DatasetAccessor {
  list<K extends CollectionName>(name: K): EntityOf<K>[];
  school(): SchoolProfile | null;
}

export type RuleAction = 'create' | 'update' | 'delete' | 'restore';

export interface RuleContext {
  collection: CollectionName;
  record: EntityOf<CollectionName>;
  previous?: EntityOf<CollectionName>;
  action: RuleAction;
}

export function normalizeName(value: string): string {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function fail(rule: string, message: string): never {
  throw new RuleViolationError(message, rule);
}

function active<T extends { deleted: boolean }>(records: T[]): T[] {
  return records.filter((record) => !record.deleted);
}

function otherId<T extends { id: string }>(record: T, id: string): boolean {
  return record.id !== id;
}

/* ------------------------------------------------------------------ helpers */

export function findStudentDuplicates(
  students: Student[],
  candidate: Pick<Student, 'id' | 'khmerName' | 'dateOfBirth' | 'studentCode'>,
): { code: Student[]; identity: Student[] } {
  const normalized = normalizeName(candidate.khmerName);
  return {
    code: active(students).filter(
      (student) =>
        otherId(student, candidate.id) &&
        student.studentCode.trim().toLowerCase() === candidate.studentCode.trim().toLowerCase(),
    ),
    identity: active(students).filter(
      (student) =>
        otherId(student, candidate.id) &&
        normalizeName(student.khmerName) === normalized &&
        student.dateOfBirth === candidate.dateOfBirth,
    ),
  };
}

/** Events active on a date, filtered by an optional class/grade. */
export function calendarEventsOn(
  events: CalendarEvent[],
  date: string,
  filter: { classIds?: string[]; gradeNumber?: number } = {},
): CalendarEvent[] {
  return active(events).filter((event) => {
    if (event.startDate > date || event.endDate < date) return false;
    const classScoped = event.classIds.length > 0;
    const gradeScoped = event.gradeNumbers.length > 0;
    if (!classScoped && !gradeScoped) return true;
    if (classScoped && filter.classIds?.some((id) => event.classIds.includes(id))) return true;
    if (
      gradeScoped &&
      filter.gradeNumber != null &&
      event.gradeNumbers.includes(filter.gradeNumber)
    ) {
      return true;
    }
    return false;
  });
}

export function isSchoolWeekday(school: SchoolProfile | null, weekday: number): boolean {
  return school?.schoolDays.includes(weekday) ?? false;
}

/**
 * A date is an expected school day when it is a configured school weekday and
 * no closure applies. Make-up days re-enable a closed day.
 */
export function isExpectedSchoolDay(
  date: string,
  school: SchoolProfile | null,
  events: CalendarEvent[],
  filter: { classIds?: string[]; gradeNumber?: number } = {},
): boolean {
  if (!school) return false;
  const applicable = calendarEventsOn(events, date, filter);
  if (applicable.some((event) => event.type === 'MAKEUP_DAY')) return true;
  const closure = applicable.some((event) =>
    ['PUBLIC_HOLIDAY', 'SCHOOL_VACATION', 'SEMESTER_BREAK', 'SPECIAL_CLOSURE'].includes(event.type),
  );
  if (closure) return false;
  return isSchoolWeekday(school, isoWeekday(date));
}

/** Counts expected school days between two dates (inclusive). */
export function countSchoolDays(
  start: string,
  end: string,
  school: SchoolProfile | null,
  events: CalendarEvent[],
  filter: { classIds?: string[]; gradeNumber?: number } = {},
): number {
  if (!isValidDateOnly(start) || !isValidDateOnly(end) || start > end) return 0;
  let count = 0;
  let cursor = start;
  const guard = 3700;
  for (let i = 0; i < guard; i += 1) {
    if (cursor > end) break;
    if (isExpectedSchoolDay(cursor, school, events, filter)) count += 1;
    const next = new Date(`${cursor}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    cursor = next.toISOString().slice(0, 10);
  }
  return count;
}

/* ------------------------------------------------------------------- rules */

export function validateRecord(ctx: RuleContext, db: DatasetAccessor): void {
  const { collection, record, previous, action } = ctx;

  switch (collection) {
    case 'school': {
      const profile = record as EntityOf<'school'>;
      if (profile.periods.some((period) => period.endTime <= period.startTime))
        fail('school.periodTime', 'Teaching periods must end after they start.');
      if (new Set(profile.periods.map((period) => period.id)).size !== profile.periods.length)
        fail('school.periodId', 'Teaching period IDs must be unique.');
      const prior = previous as EntityOf<'school'> | undefined;
      if (
        prior &&
        JSON.stringify(prior.periods) !== JSON.stringify(profile.periods) &&
        active(db.list('scheduleEntries')).some((entry) => !scheduleSpan(entry, profile.periods))
      )
        fail(
          'school.periodInUse',
          'These period changes would invalidate a saved lesson block. Update the affected lessons first.',
        );
      break;
    }

    case 'students': {
      const student = record as EntityOf<'students'>;
      if (!isValidDateOnly(student.dateOfBirth)) fail('student.dob', 'Date of birth is invalid.');
      if (student.dateOfBirth > new Date().toISOString().slice(0, 10)) {
        fail('student.dob', 'Date of birth cannot be in the future.');
      }
      const duplicates = findStudentDuplicates(db.list('students'), student);
      if (duplicates.code.length > 0) {
        fail('student.code', `Student code ${student.studentCode} is already in use.`);
      }
      if (duplicates.identity.length > 0) {
        fail(
          'student.duplicate',
          'A student with the same Khmer name and date of birth already exists. Open the existing record instead of creating a duplicate.',
        );
      }
      break;
    }

    case 'studentEnrollments': {
      const enrollment = record as EntityOf<'studentEnrollments'>;
      if (!db.list('students').some((s) => s.id === enrollment.studentId && !s.deleted)) {
        fail('enrollment.student', 'The selected student no longer exists.');
      }
      if (!db.list('academicYears').some((y) => y.id === enrollment.academicYearId && !y.deleted)) {
        fail('enrollment.year', 'The selected academic year no longer exists.');
      }
      const duplicate = active(db.list('studentEnrollments')).find(
        (candidate) =>
          otherId(candidate, enrollment.id) &&
          candidate.studentId === enrollment.studentId &&
          candidate.academicYearId === enrollment.academicYearId &&
          candidate.status === 'ACTIVE',
      );
      if (duplicate && enrollment.status === 'ACTIVE') {
        fail('enrollment.duplicate', 'This student is already enrolled in that academic year.');
      }
      if (enrollment.classId) {
        const cls = db.list('classes').find((c) => c.id === enrollment.classId && !c.deleted);
        if (!cls) fail('enrollment.class', 'The selected class no longer exists.');
        if (cls.academicYearId !== enrollment.academicYearId) {
          fail('enrollment.class', 'The class belongs to a different academic year.');
        }
        if (cls.gradeNumber !== enrollment.gradeNumber) {
          fail('enrollment.grade', 'The class grade does not match the enrollment grade.');
        }
      }
      break;
    }

    case 'studentGuardians': {
      const link = record as EntityOf<'studentGuardians'>;
      if (!db.list('students').some((s) => s.id === link.studentId && !s.deleted)) {
        fail('guardianLink.student', 'The selected student no longer exists.');
      }
      if (!db.list('guardians').some((g) => g.id === link.guardianId && !g.deleted)) {
        fail('guardianLink.guardian', 'The selected guardian no longer exists.');
      }
      if (link.isPrimary) {
        const existingPrimary = active(db.list('studentGuardians')).find(
          (candidate) =>
            otherId(candidate, link.id) &&
            candidate.studentId === link.studentId &&
            candidate.isPrimary,
        );
        if (existingPrimary) {
          fail(
            'guardianLink.primary',
            'This student already has a primary guardian. Change the existing primary guardian first.',
          );
        }
      }
      break;
    }

    case 'teachers': {
      const teacher = record as EntityOf<'teachers'>;
      const duplicate = active(db.list('teachers')).find(
        (candidate) =>
          otherId(candidate, teacher.id) &&
          candidate.teacherCode.trim().toLowerCase() === teacher.teacherCode.trim().toLowerCase(),
      );
      if (duplicate) fail('teacher.code', 'That teacher code is already in use.');
      break;
    }

    case 'staff': {
      const member = record as EntityOf<'staff'>;
      const duplicate = active(db.list('staff')).find(
        (candidate) =>
          otherId(candidate, member.id) &&
          candidate.staffCode.trim().toLowerCase() === member.staffCode.trim().toLowerCase(),
      );
      if (duplicate) fail('staff.code', 'That staff code is already in use.');
      break;
    }

    case 'subjects': {
      const subject = record as EntityOf<'subjects'>;
      const duplicate = active(db.list('subjects')).find(
        (candidate) =>
          otherId(candidate, subject.id) &&
          (candidate.code.trim().toLowerCase() === subject.code.trim().toLowerCase() ||
            (normalizeName(candidate.nameEn) === normalizeName(subject.nameEn) &&
              candidate.nameKm === subject.nameKm)),
      );
      if (duplicate) fail('subject.code', 'That subject code or name already exists.');
      break;
    }

    case 'classes': {
      const cls = record as EntityOf<'classes'>;
      if (!CLASS_LETTERS.includes(cls.label as (typeof CLASS_LETTERS)[number])) {
        fail(
          'class.label',
          'Class label must be a valid Khmer letter (ក-អ) or Latin letter (A-Z).',
        );
      }
      const year = db
        .list('academicYears')
        .find((item) => item.id === cls.academicYearId && !item.deleted);
      if (
        cls.attendanceSessionId &&
        !db.school()?.attendanceSessions.some((session) => session.id === cls.attendanceSessionId)
      )
        fail('class.session', 'Choose a configured attendance session.');
      const periods = cls.assessmentPeriods;
      const priorPeriods = (previous as EntityOf<'classes'> | undefined)?.assessmentPeriods ?? [];
      if (
        priorPeriods.some(
          (period) =>
            !periods.some((item) => item.id === period.id) &&
            db
              .list('examinationScores')
              .some(
                (score) =>
                  !score.deleted && score.classId === cls.id && score.termOrMonth === period.id,
              ),
        )
      )
        fail(
          'class.periodInUse',
          'A term with saved scores cannot be removed. Edit its name or dates instead.',
        );
      if (new Set(periods.map((period) => period.id)).size !== periods.length)
        fail('class.periods', 'Term and semester IDs must be unique.');
      for (const period of periods) {
        if (
          period.endDate < period.startDate ||
          (year && (period.startDate < year.startDate || period.endDate > year.endDate))
        )
          fail(
            'class.periodDates',
            'Term and semester dates must be ordered and inside the academic year.',
          );
        if (
          periods.some(
            (other) =>
              other.id !== period.id &&
              other.kind === period.kind &&
              dateRangesOverlap(period.startDate, period.endDate, other.startDate, other.endDate),
          )
        )
          fail('class.periodOverlap', 'Periods of the same type cannot overlap.');
      }
      const duplicate = active(db.list('classes')).find(
        (candidate) =>
          otherId(candidate, cls.id) &&
          candidate.academicYearId === cls.academicYearId &&
          candidate.gradeNumber === cls.gradeNumber &&
          candidate.label === cls.label,
      );
      if (duplicate) {
        fail(
          'class.duplicate',
          `Grade ${cls.gradeNumber}${cls.label} already exists in this academic year.`,
        );
      }
      if (
        !db.list('academicYears').some((year) => year.id === cls.academicYearId && !year.deleted)
      ) {
        fail('class.year', 'The selected academic year no longer exists.');
      }
      if (cls.homeroomTeacherId) {
        const teacher = db
          .list('teachers')
          .find((candidate) => candidate.id === cls.homeroomTeacherId && !candidate.deleted);
        if (!teacher) fail('class.homeroom', 'The selected homeroom teacher no longer exists.');
      }
      break;
    }

    case 'teachingAssignments': {
      if (action === 'delete') break;
      const assignment = record as EntityOf<'teachingAssignments'>;
      const cls = db.list('classes').find((c) => c.id === assignment.classId && !c.deleted);
      if (!cls) fail('assignment.class', 'The selected class no longer exists.');
      if (cls.academicYearId !== assignment.academicYearId) {
        fail('assignment.year', 'The class belongs to a different academic year.');
      }
      if (!db.list('teachers').some((t) => t.id === assignment.teacherId && !t.deleted)) {
        fail('assignment.teacher', 'The selected teacher no longer exists.');
      }
      const teacher = db
        .list('teachers')
        .find((item) => item.id === assignment.teacherId && !item.deleted);
      const prior = previous as EntityOf<'teachingAssignments'> | undefined;
      if (
        (action !== 'update' ||
          !prior ||
          prior.teacherId !== assignment.teacherId ||
          prior.subjectId !== assignment.subjectId) &&
        !teacherHasSubject(teacher, assignment.subjectId)
      )
        fail('assignment.teacherSubject', 'Choose a subject configured in this teacher’s profile.');
      const subject = db.list('subjects').find((s) => s.id === assignment.subjectId && !s.deleted);
      if (!subject) fail('assignment.subject', 'The selected subject no longer exists.');
      if (!subject.gradeNumbers.includes(cls.gradeNumber)) {
        fail('assignment.grade', 'This subject is not offered in the class grade.');
      }
      if (assignment.endDate && assignment.endDate < assignment.startDate) {
        fail('assignment.dates', 'The end date must be after the start date.');
      }
      const overlap = active(db.list('teachingAssignments')).find(
        (candidate) =>
          otherId(candidate, assignment.id) &&
          candidate.teacherId === assignment.teacherId &&
          candidate.classId === assignment.classId &&
          candidate.subjectId === assignment.subjectId &&
          dateRangesOverlap(
            candidate.startDate,
            candidate.endDate ?? '9999-12-31',
            assignment.startDate,
            assignment.endDate ?? '9999-12-31',
          ),
      );
      if (overlap)
        fail('assignment.overlap', 'An identical assignment already covers these dates.');
      break;
    }

    case 'homeroomAssignments': {
      if (action === 'delete') break;
      const assignment = record as EntityOf<'homeroomAssignments'>;
      if (assignment.endDate && assignment.endDate < assignment.startDate) {
        fail('homeroom.dates', 'The end date must be after the start date.');
      }
      if (!db.list('classes').some((c) => c.id === assignment.classId && !c.deleted)) {
        fail('homeroom.class', 'The selected class no longer exists.');
      }
      const overlap = active(db.list('homeroomAssignments')).find(
        (candidate) =>
          otherId(candidate, assignment.id) &&
          candidate.classId === assignment.classId &&
          dateRangesOverlap(
            candidate.startDate,
            candidate.endDate ?? '9999-12-31',
            assignment.startDate,
            assignment.endDate ?? '9999-12-31',
          ),
      );
      if (overlap) {
        fail(
          'homeroom.overlap',
          'This class already has a homeroom teacher for an overlapping period. End the previous assignment first.',
        );
      }
      break;
    }

    case 'scheduleEntries': {
      if (action === 'delete') break;
      const entry = record as EntityOf<'scheduleEntries'>;
      const school = db.school();
      const cls = db.list('classes').find((c) => c.id === entry.classId && !c.deleted);
      if (!cls) fail('schedule.class', 'The selected class no longer exists.');
      if (entry.subjectId) {
        const subject = db
          .list('subjects')
          .find((item) => item.id === entry.subjectId && !item.deleted);
        if (!subject || !subject.gradeNumbers.includes(cls.gradeNumber))
          fail('schedule.subjectGrade', 'Choose a subject offered in this class grade.');
        if (
          entry.teacherId &&
          !teacherHasSubject(
            db.list('teachers').find((item) => item.id === entry.teacherId && !item.deleted),
            entry.subjectId,
          )
        )
          fail('schedule.teacherSubject', 'Choose a subject configured in this teacher’s profile.');
      }
      if (!isSchoolWeekday(school, entry.dayOfWeek)) {
        fail(
          'schedule.day',
          'That weekday is not part of the configured school week. Update the school week in Settings if needed.',
        );
      }
      if (!scheduleSpan(entry, school?.periods ?? []))
        fail(
          'schedule.span',
          'Choose a valid lesson block using consecutive teaching periods without a break.',
        );
      const conflict = active(db.list('scheduleEntries')).find((candidate) => {
        if (!otherId(candidate, entry.id)) return false;
        if (candidate.academicYearId !== entry.academicYearId) return false;
        if (candidate.dayOfWeek !== entry.dayOfWeek) return false;
        if (!lessonSpansOverlap(candidate, entry, school?.periods ?? [])) return false;
        const teacherConflict = entry.teacherId !== null && candidate.teacherId === entry.teacherId;
        const roomConflict =
          entry.room.trim() !== '' &&
          candidate.room.trim().toLowerCase() === entry.room.trim().toLowerCase();
        const classConflict = candidate.classId === entry.classId;
        return teacherConflict || roomConflict || classConflict;
      });
      if (conflict) {
        fail(
          'schedule.conflict',
          'That teaching period is already used by the same class, teacher or room.',
        );
      }
      break;
    }

    case 'attendance': {
      const record2 = record as Attendance;
      if (!db.list('students').some((s) => s.id === record2.studentId && !s.deleted)) {
        fail('attendance.student', 'The selected student no longer exists.');
      }
      if (!isValidDateOnly(record2.date)) fail('attendance.date', 'Attendance date is invalid.');
      const duplicate = active(db.list('attendance')).find(
        (candidate) =>
          otherId(candidate, record2.id) &&
          candidate.studentId === record2.studentId &&
          candidate.date === record2.date &&
          candidate.sessionId === record2.sessionId &&
          candidate.periodId === record2.periodId,
      );
      if (duplicate) {
        fail(
          'attendance.duplicate',
          'Attendance is already recorded for this student, date and session. Edit the existing record instead.',
        );
      }
      const reasonRequired =
        record2.status === 'ABSENT' ||
        record2.status === 'SICK' ||
        record2.status === 'EXCUSED_LEAVE' ||
        (record2.status === 'LATE' && schoolOf(db).lateReasonRequired);
      if (reasonRequired && record2.reason.trim().length < 2) {
        fail('attendance.reason', 'A reason is required for this attendance status.');
      }
      if (record2.status === 'EXCUSED_LEAVE' && record2.authorizationDetails.trim().length < 2) {
        fail('attendance.authorization', 'Authorization details are required for excused leave.');
      }
      const cls = db.list('classes').find((c) => c.id === record2.classId && !c.deleted);
      if (!cls) fail('attendance.class', 'The selected class no longer exists.');
      if (cls.academicYearId !== record2.academicYearId) {
        fail('attendance.year', 'The class belongs to a different academic year.');
      }
      const events = db.list('calendarEvents');
      const onDate = calendarEventsOn(events, record2.date, {
        classIds: [record2.classId],
        gradeNumber: cls.gradeNumber,
      });
      const isMakeup = onDate.some((event) => event.type === 'MAKEUP_DAY');
      const closure = onDate.find((event) =>
        ['PUBLIC_HOLIDAY', 'SCHOOL_VACATION', 'SEMESTER_BREAK', 'SPECIAL_CLOSURE'].includes(
          event.type,
        ),
      );
      if (closure && !isMakeup) {
        fail(
          'attendance.closure',
          `Attendance cannot be recorded on ${record2.date}: ${closure.titleEn} (${closure.type}).`,
        );
      }
      break;
    }

    case 'sickReports': {
      const report = record as EntityOf<'sickReports'>;
      if (report.endDate < report.startDate) {
        fail('sick.dates', 'The end date must be on or after the start date.');
      }
      if (!db.list('students').some((s) => s.id === report.studentId && !s.deleted)) {
        fail('sick.student', 'The selected student no longer exists.');
      }
      break;
    }

    case 'leaveRequests': {
      const request = record as EntityOf<'leaveRequests'>;
      if (request.endDate < request.startDate) {
        fail('leave.dates', 'The end date must be on or after the start date.');
      }
      if (!db.list('students').some((s) => s.id === request.studentId && !s.deleted)) {
        fail('leave.student', 'The selected student no longer exists.');
      }
      break;
    }

    case 'calendarEvents': {
      const event = record as EntityOf<'calendarEvents'>;
      if (event.endDate < event.startDate) {
        fail('calendar.dates', 'The end date must be on or after the start date.');
      }
      break;
    }

    case 'academicYears': {
      const year = record as AcademicYear;
      if (year.endDate <= year.startDate) {
        fail('year.dates', 'The academic year end date must be after the start date.');
      }
      const overlap = active(db.list('academicYears')).find(
        (candidate) =>
          otherId(candidate, year.id) &&
          candidate.status !== 'CLOSED' &&
          year.status !== 'CLOSED' &&
          dateRangesOverlap(candidate.startDate, candidate.endDate, year.startDate, year.endDate),
      );
      if (overlap) {
        fail(
          'year.overlap',
          `This range overlaps the academic year ${overlap.label} (${overlap.startDate} – ${overlap.endDate}).`,
        );
      }
      for (const term of year.terms) {
        if (term.endDate < term.startDate)
          fail('year.term', `Term ${term.nameEn} has invalid dates.`);
        if (term.startDate < year.startDate || term.endDate > year.endDate) {
          fail('year.term', `Term ${term.nameEn} falls outside the academic year.`);
        }
      }
      break;
    }

    case 'promotionDecisions': {
      const decision = record as EntityOf<'promotionDecisions'>;
      if (decision.outcome === 'PROMOTED' && decision.toGrade !== decision.fromGrade + 1) {
        fail('promotion.grade', 'Promoted students must move to the next grade.');
      }
      if (decision.outcome === 'REPEATING' && decision.toGrade !== decision.fromGrade) {
        fail('promotion.grade', 'Repeating students stay in the same grade.');
      }
      if (decision.outcome === 'GRADUATED' && decision.fromGrade !== 12) {
        fail('promotion.grade', 'Only Grade 12 students can graduate.');
      }
      if (
        (decision.outcome === 'PROMOTED' || decision.outcome === 'REPEATING') &&
        !decision.toAcademicYearId
      ) {
        fail('promotion.year', 'Select the next academic year for this student.');
      }
      break;
    }

    case 'users': {
      const user = record as EntityOf<'users'>;
      const duplicate = active(db.list('users')).find(
        (candidate) =>
          otherId(candidate, user.id) &&
          (candidate.email.toLowerCase() === user.email.toLowerCase() ||
            (user.googleSub !== '' && candidate.googleSub === user.googleSub)),
      );
      if (duplicate) fail('user.duplicate', 'That email or Google account is already registered.');
      if (user.role === 'STAFF' && user.permissions.length === 0) {
        fail('user.permissions', 'Grant at least one permission to a Staff account.');
      }
      if (action === 'update' && previous) {
        const previousUser = previous as EntityOf<'users'>;
        const previousAdmins = active(db.list('users')).filter(
          (candidate) => candidate.role === 'ADMIN' && candidate.status === 'ACTIVE',
        );
        if (
          previousUser.role === 'ADMIN' &&
          (user.role !== 'ADMIN' || user.status !== 'ACTIVE') &&
          previousAdmins.length <= 1
        ) {
          fail('user.lastAdmin', 'The school must keep at least one active Admin account.');
        }
      }
      break;
    }

    case 'files': {
      const file = record as EntityOf<'files'>;
      if (file.size > 25 * 1024 * 1024) fail('file.size', 'Files must be 25 MB or smaller.');
      break;
    }

    case 'yearEndRuns': {
      const run = record as EntityOf<'yearEndRuns'>;
      if (run.status === 'APPLIED' && run.decisionIds.length === 0) {
        fail('yearEnd.empty', 'A year-end run needs at least one promotion decision.');
      }
      break;
    }

    default:
      break;
  }
}

function schoolOf(db: DatasetAccessor): SchoolProfile {
  const school = db.school();
  if (!school) fail('school.missing', 'Complete school setup before recording attendance.');
  return school;
}

export function assertWithinAcademicYear(
  date: string,
  year: Pick<AcademicYear, 'startDate' | 'endDate'> | undefined,
  rule = 'date.outsideYear',
): void {
  if (!year) fail(rule, 'Select an academic year first.');
  if (date < year.startDate || date > year.endDate) {
    fail(
      rule,
      `The date ${date} is outside the academic year (${year.startDate} – ${year.endDate}).`,
    );
  }
}
