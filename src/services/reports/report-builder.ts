import { i18n } from '@/i18n';
import { scheduleSpan } from '@/lib/schedule-span';
import { gradeLabel, classLabel } from '@/lib/school-labels';
import type { SchoolDatabase } from '@/services/db/database';
import type { ExportColumn, ExportRow } from '@/services/exports/export';
import { cambodiaToday, enumerateDates, formatDate, monthKey } from '@/lib/date';
import { PermissionError, AppError } from '@/services/db/errors';
import type { AttendanceStatus } from '@/types/domain';
import { GRADES, SCHOOL_LEVEL_GRADES, type SchoolLevel } from '@/lib/constants';

export const REPORT_IDS = [
  'studentRoster',
  'studentsByGrade',
  'studentsByClass',
  'attendanceByDate',
  'attendanceByStudent',
  'monthlyAttendance',
  'sickSummary',
  'excusedSummary',
  'teacherAssignments',
  'classTimetable',
  'transferHistory',
  'promotionSummary',
] as const;

export type ReportId = (typeof REPORT_IDS)[number];

export interface ReportFilters {
  academicYearId: string;
  schoolLevel?: SchoolLevel | 'ALL' | null;
  gradeNumber?: number | null;
  classId?: string | null;
  date?: string;
  startDate?: string;
  endDate?: string;
  studentId?: string | null;
}

export interface ReportResult {
  id: ReportId;
  title: string;
  subtitle: string;
  columns: ExportColumn[];
  rows: ExportRow[];
  /** Reports that expose restricted medical/leave detail. */
  restricted: boolean;
  filtersUsed: string[];
}

type Params = {
  reportId: ReportId;
  filters: ReportFilters;
  language: 'km' | 'en';
  t: (key: string, options?: Record<string, unknown>) => string;
};

const khmerHeading = i18n.getFixedT('km');

const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: 'attendance.present',
  ABSENT: 'attendance.absent',
  SICK: 'attendance.sick',
  LATE: 'attendance.late',
  EXCUSED_LEAVE: 'attendance.excused',
};

export function buildReport(
  db: SchoolDatabase,
  { reportId, filters, language, t }: Params,
): ReportResult {
  const heading = (key: string) => ({ label: t(key), exportLabel: khmerHeading(key) });
  if (!db.actor) throw new PermissionError('REPORT_VIEW');
  if (db.actor.role !== 'ADMIN' && !filters.classId)
    throw new AppError(
      language === 'km'
        ? 'សូមជ្រើសរើសថ្នាក់។ របាយការណ៍ទូទាំងសាលាសម្រាប់អ្នកគ្រប់គ្រងប៉ុណ្ណោះ។'
        : 'Select a class. School-wide reports are available to administrators only.',
      'VALIDATION',
    );
  if (db.actor.role === 'TEACHER' && filters.classId) {
    const teacher = db.currentTeacherProfile();
    const assigned =
      teacher &&
      [...db.list('homeroomAssignments'), ...db.list('teachingAssignments')].some(
        (item) =>
          !item.deleted &&
          item.teacherId === teacher.id &&
          item.classId === filters.classId &&
          item.academicYearId === filters.academicYearId,
      );
    if (!assigned) throw new PermissionError('CLASS_ACCESS');
  }
  const year = db.list('academicYears').find((item) => item.id === filters.academicYearId);
  const classes = db.list('classes');
  const students = db.list('students');
  const enrollments = db.list('studentEnrollments');
  const guardians = db.list('guardians');
  const links = db.list('studentGuardians');
  const teachers = db.list('teachers');
  const subjects = db.list('subjects');

  const studentMap = new Map(students.map((student) => [student.id, student]));
  const classMap = new Map(classes.map((item) => [item.id, item]));
  const subjectMap = new Map(subjects.map((subject) => [subject.id, subject]));
  const teacherMap = new Map(teachers.map((teacher) => [teacher.id, teacher]));

  const yearEnrollments = enrollments.filter(
    (item) => item.academicYearId === filters.academicYearId && item.status === 'ACTIVE',
  );

  const levelGrades =
    filters.schoolLevel && filters.schoolLevel !== 'ALL'
      ? SCHOOL_LEVEL_GRADES[filters.schoolLevel]
      : null;

  const isGradeMatch = (grade: number | undefined | null) => {
    if (grade == null) return false;
    if (levelGrades && !levelGrades.includes(grade)) return false;
    if (filters.gradeNumber != null && grade !== filters.gradeNumber) return false;
    return true;
  };

  const filteredEnrollments = yearEnrollments.filter(
    (item) =>
      isGradeMatch(item.gradeNumber) &&
      (!filters.classId || item.classId === filters.classId),
  );

  const inFilteredClass = (classId: string | null) => {
    if (!filters.classId) return true;
    return classId === filters.classId;
  };

  const guardianFor = (studentId: string) => {
    const link = links
      .filter((item) => item.studentId === studentId)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.priority - b.priority)[0];
    return link ? (guardians.find((guardian) => guardian.id === link.guardianId) ?? null) : null;
  };

  const className = (classId: string | null | undefined) => {
    if (!classId) return '';
    const item = classMap.get(classId);
    return item ? classLabel(item, language) : '';
  };

  const base = {
    id: reportId,
    restricted: false,
    filtersUsed: [] as string[],
    subtitle: year?.label ?? '',
  };

  switch (reportId) {
    case 'studentRoster': {
      const columns: ExportColumn[] = [
        { key: 'code', ...heading('students.code'), width: 14 },
        { key: 'nameKm', ...heading('students.khmerName'), width: 26 },
        { key: 'nameEn', ...heading('students.englishName'), width: 26 },
        { key: 'gender', ...heading('common.gender'), width: 10 },
        { key: 'dob', ...heading('students.dateOfBirth'), width: 14 },
        { key: 'grade', ...heading('students.currentGrade'), width: 10 },
        { key: 'class', ...heading('students.currentClass'), width: 10 },
        { key: 'guardian', ...heading('guardians.title'), width: 22 },
        { key: 'phone', ...heading('common.phone'), width: 16 },
        { key: 'status', ...heading('common.status'), width: 12 },
      ];
      const rows = filteredEnrollments
        .flatMap<ExportRow>((enrollment) => {
          const student = studentMap.get(enrollment.studentId);
          if (!student) return [];
          const guardian = guardianFor(student.id);
          return [
            {
              code: student.studentCode,
              nameKm: student.khmerName,
              nameEn: student.englishName,
              gender: t(`genders.${student.gender}`),
              dob: formatDate(student.dateOfBirth, language),
              grade: gradeLabel(enrollment.gradeNumber, language),
              class: className(enrollment.classId),
              guardian: guardian?.khmerName ?? '',
              phone: guardian?.phone ?? '',
              status: t(`status.${student.status}`),
            },
          ];
        })
        .sort(
          (a, b) =>
            String(a.class).localeCompare(String(b.class)) ||
            String(a.nameKm).localeCompare(String(b.nameKm)),
        );
      return { ...base, title: t('reports.studentRoster'), columns, rows };
    }

    case 'studentsByGrade': {
      const columns: ExportColumn[] = [
        { key: 'grade', label: gradeLabel('').trim(), exportLabel: gradeLabel('', 'km').trim(), width: 14 },
        { key: 'students', ...heading('dashboard.students'), width: 14 },
        { key: 'classes', ...heading('grades.classes'), width: 12 },
        { key: 'female', ...heading('genders.FEMALE'), width: 12 },
      ];
      const rows: ExportRow[] = GRADES
        .filter((grade) => {
          if (!isGradeMatch(grade)) return false;
          if (grade === 0) {
            return (
              filters.gradeNumber === 0 ||
              filteredEnrollments.some((item) => item.gradeNumber === 0) ||
              classes.some(
                (item) => item.academicYearId === filters.academicYearId && item.gradeNumber === 0,
              )
            );
          }
          return true;
        })
        .map((grade) => {
          const list = filteredEnrollments.filter((item) => item.gradeNumber === grade);
          return {
            grade: gradeLabel(grade, language),
            students: list.length,
            classes: classes.filter(
              (item) =>
                item.academicYearId === filters.academicYearId &&
                item.gradeNumber === grade &&
                inFilteredClass(item.id),
            ).length,
            female: list.filter((item) => studentMap.get(item.studentId)?.gender === 'FEMALE')
              .length,
          };
        });
      return { ...base, title: t('reports.studentsByGrade'), columns, rows };
    }

    case 'studentsByClass': {
      const columns: ExportColumn[] = [
        { key: 'class', ...heading('classes.fullName'), width: 12 },
        { key: 'grade', ...heading('classes.grade'), width: 10 },
        { key: 'homeroom', ...heading('classes.homeroomTeacher'), width: 24 },
        { key: 'students', ...heading('dashboard.students'), width: 12 },
        { key: 'capacity', ...heading('classes.capacity'), width: 10 },
        { key: 'room', ...heading('classes.room'), width: 10 },
      ];
      const rows = classes
        .filter((item) => item.academicYearId === filters.academicYearId && !item.deleted)
        .filter(
          (item) =>
            isGradeMatch(item.gradeNumber) &&
            (!filters.classId || item.id === filters.classId),
        )
        .sort((a, b) => a.gradeNumber - b.gradeNumber || a.label.localeCompare(b.label))
        .map((item) => ({
          class: classLabel(item, language),
          grade: gradeLabel(item.gradeNumber, language),
          homeroom: item.homeroomTeacherId
            ? (teacherMap.get(item.homeroomTeacherId)?.khmerName ?? '')
            : '',
          students: yearEnrollments.filter((enrollment) => enrollment.classId === item.id).length,
          capacity: item.capacity,
          room: item.room,
        }));
      return { ...base, title: t('reports.studentsByClass'), columns, rows };
    }

    case 'attendanceByDate': {
      const date = filters.date ?? cambodiaToday();
      const columns: ExportColumn[] = [
        { key: 'date', ...heading('common.date'), width: 14 },
        { key: 'class', ...heading('classes.fullName'), width: 12 },
        { key: 'student', ...heading('students.title'), width: 24 },
        { key: 'code', ...heading('students.code'), width: 14 },
        { key: 'status', ...heading('attendance.status'), width: 14 },
        { key: 'reason', ...heading('attendance.reason'), width: 30 },
      ];
      const rows = db
        .list('attendance')
        .filter(
          (record) =>
            record.date === date &&
            record.academicYearId === filters.academicYearId &&
            inFilteredClass(record.classId),
        )
        .sort(
          (a, b) => a.classId.localeCompare(b.classId) || a.studentId.localeCompare(b.studentId),
        )
        .map((record) => ({
          date: formatDate(record.date, language),
          class: className(record.classId),
          student: studentMap.get(record.studentId)?.khmerName ?? '',
          code: studentMap.get(record.studentId)?.studentCode ?? '',
          status: t(ATTENDANCE_LABELS[record.status]),
          reason: record.reason,
        }));
      return {
        ...base,
        title: t('reports.attendanceByDate'),
        subtitle: `${base.subtitle} · ${formatDate(date, language)}`,
        columns,
        rows,
        filtersUsed: ['date'],
      };
    }

    case 'attendanceByStudent': {
      const start = filters.startDate ?? year?.startDate ?? cambodiaToday();
      const end = filters.endDate ?? year?.endDate ?? cambodiaToday();
      const columns: ExportColumn[] = [
        { key: 'code', ...heading('students.code'), width: 14 },
        { key: 'student', ...heading('students.title'), width: 24 },
        { key: 'class', ...heading('classes.fullName'), width: 12 },
        { key: 'present', ...heading('attendance.present'), width: 10 },
        { key: 'absent', ...heading('attendance.absent'), width: 10 },
        { key: 'sick', ...heading('attendance.sick'), width: 10 },
        { key: 'late', ...heading('attendance.late'), width: 10 },
        { key: 'excused', ...heading('attendance.excused'), width: 10 },
        { key: 'rate', ...heading('attendance.percentage'), width: 12 },
      ];
      const records = db
        .list('attendance')
        .filter(
          (record) =>
            record.academicYearId === filters.academicYearId &&
            record.date >= start &&
            record.date <= end &&
            inFilteredClass(record.classId) &&
            (!filters.studentId || record.studentId === filters.studentId),
        );
      const rows = filteredEnrollments
        .filter((enrollment) => !filters.studentId || enrollment.studentId === filters.studentId)
        .map((enrollment) => {
          const student = studentMap.get(enrollment.studentId);
          const own = records.filter((record) => record.studentId === enrollment.studentId);
          const count = (status: AttendanceStatus) =>
            own.filter((record) => record.status === status).length;
          const total = own.length;
          const attended = count('PRESENT') + count('LATE');
          return {
            code: student?.studentCode ?? '',
            student: student?.khmerName ?? '',
            class: className(enrollment.classId),
            present: count('PRESENT'),
            absent: count('ABSENT'),
            sick: count('SICK'),
            late: count('LATE'),
            excused: count('EXCUSED_LEAVE'),
            rate: total === 0 ? '—' : `${Math.round((attended / total) * 100)}%`,
          };
        })
        .filter((row) => row.student);
      return {
        ...base,
        title: t('reports.attendanceByStudent'),
        subtitle: `${base.subtitle} · ${formatDate(start, language)} – ${formatDate(end, language)}`,
        columns,
        rows,
        filtersUsed: ['startDate', 'endDate'],
      };
    }

    case 'monthlyAttendance': {
      const start = filters.startDate ?? year?.startDate ?? cambodiaToday();
      const end = filters.endDate ?? year?.endDate ?? cambodiaToday();
      const columns: ExportColumn[] = [
        { key: 'month', ...heading('dashboard.monthlyAttendance'), width: 14 },
        { key: 'present', ...heading('attendance.present'), width: 10 },
        { key: 'absent', ...heading('attendance.absent'), width: 10 },
        { key: 'sick', ...heading('attendance.sick'), width: 10 },
        { key: 'late', ...heading('attendance.late'), width: 10 },
        { key: 'excused', ...heading('attendance.excused'), width: 10 },
        { key: 'rate', ...heading('attendance.percentage'), width: 12 },
      ];
      const records = db
        .list('attendance')
        .filter(
          (record) =>
            record.academicYearId === filters.academicYearId &&
            record.date >= start &&
            record.date <= end &&
            inFilteredClass(record.classId),
        );
      const months = [...new Set(records.map((record) => monthKey(record.date)))].sort();
      const rows = months.map((month) => {
        const own = records.filter((record) => monthKey(record.date) === month);
        const count = (status: AttendanceStatus) =>
          own.filter((record) => record.status === status).length;
        return {
          month,
          present: count('PRESENT'),
          absent: count('ABSENT'),
          sick: count('SICK'),
          late: count('LATE'),
          excused: count('EXCUSED_LEAVE'),
          rate: own.length
            ? `${Math.round(((count('PRESENT') + count('LATE')) / own.length) * 100)}%`
            : '—',
        };
      });
      return {
        ...base,
        title: t('reports.monthlyAttendance'),
        subtitle: `${base.subtitle} · ${formatDate(start, language)} – ${formatDate(end, language)}`,
        columns,
        rows,
      };
    }

    case 'sickSummary': {
      const columns: ExportColumn[] = [
        { key: 'student', ...heading('sick.student'), width: 24 },
        { key: 'class', ...heading('classes.fullName'), width: 12 },
        { key: 'start', ...heading('sick.startDate'), width: 14 },
        { key: 'end', ...heading('sick.endDate'), width: 14 },
        { key: 'days', ...heading('sick.days'), width: 10 },
        { key: 'status', ...heading('sick.approval'), width: 12 },
        { key: 'notified', ...heading('sick.guardianNotified'), width: 12 },
      ];
      const rows = db
        .list('sickReports')
        .filter(
          (report) =>
            report.startDate <= (year?.endDate ?? '9999-12-31') &&
            report.endDate >= (year?.startDate ?? '0000-01-01') &&
            filteredEnrollments.some((item) => item.studentId === report.studentId),
        )
        .sort((a, b) => a.startDate.localeCompare(b.startDate))
        .map((report) => {
          const enrollment = yearEnrollments.find((item) => item.studentId === report.studentId);
          return {
            student: studentMap.get(report.studentId)?.khmerName ?? '',
            class: className(enrollment?.classId),
            start: formatDate(report.startDate, language),
            end: formatDate(report.endDate, language),
            days: enumerateDates(report.startDate, report.endDate).length,
            status: t(`status.${report.approvalStatus}`),
            notified: report.guardianNotified ? t('common.yes') : t('common.no'),
          };
        });
      return { ...base, title: t('reports.sickSummary'), columns, rows, restricted: true };
    }

    case 'excusedSummary': {
      const columns: ExportColumn[] = [
        { key: 'student', ...heading('leave.student'), width: 24 },
        { key: 'type', ...heading('leave.type'), width: 16 },
        { key: 'start', ...heading('leave.startDate'), width: 14 },
        { key: 'end', ...heading('leave.endDate'), width: 14 },
        { key: 'status', ...heading('leave.status'), width: 12 },
        { key: 'guardian', ...heading('leave.guardianName'), width: 20 },
      ];
      const rows = db
        .list('leaveRequests')
        .filter(
          (request) =>
            request.status === 'APPROVED' &&
            filteredEnrollments.some((item) => item.studentId === request.studentId) &&
            request.startDate <= (year?.endDate ?? '9999-12-31') &&
            request.endDate >= (year?.startDate ?? '0000-01-01'),
        )
        .filter((request) => {
          if (!filters.studentId) return true;
          return request.studentId === filters.studentId;
        })
        .sort((a, b) => a.startDate.localeCompare(b.startDate))
        .map((request) => ({
          student: studentMap.get(request.studentId)?.khmerName ?? '',
          type: t(`leave.types.${request.leaveType}`),
          start: formatDate(request.startDate, language),
          end: formatDate(request.endDate, language),
          status: t(`status.${request.status}`),
          guardian: request.guardianName,
        }));
      return { ...base, title: t('reports.excusedSummary'), columns, rows, restricted: true };
    }

    case 'teacherAssignments': {
      const columns: ExportColumn[] = [
        { key: 'teacher', ...heading('assignments.teacher'), width: 24 },
        { key: 'subject', ...heading('assignments.subject'), width: 20 },
        { key: 'class', ...heading('assignments.class'), width: 12 },
        { key: 'start', ...heading('assignments.startDate'), width: 14 },
        { key: 'end', ...heading('assignments.endDate'), width: 14 },
      ];
      const rows = db
        .list('teachingAssignments')
        .filter((assignment) => assignment.academicYearId === filters.academicYearId)
        .filter((assignment) => !filters.classId || assignment.classId === filters.classId)
        .filter((assignment) =>
          isGradeMatch(classMap.get(assignment.classId)?.gradeNumber),
        )
        .map((assignment) => ({
          teacher: teacherMap.get(assignment.teacherId)?.khmerName ?? '',
          subject: (() => {
            const subject = subjectMap.get(assignment.subjectId);
            return subject ? (language === 'km' ? subject.nameKm : subject.nameEn) : '';
          })(),
          class: className(assignment.classId),
          start: formatDate(assignment.startDate, language),
          end: assignment.endDate
            ? formatDate(assignment.endDate, language)
            : t('assignments.ongoing'),
        }));
      return { ...base, title: t('reports.teacherAssignments'), columns, rows };
    }

    case 'classTimetable': {
      const columns: ExportColumn[] = [
        { key: 'day', ...heading('schedule.period'), width: 14 },
        { key: 'period', ...heading('schedule.period'), width: 18 },
        { key: 'subject', ...heading('assignments.subject'), width: 22 },
        { key: 'teacher', ...heading('assignments.teacher'), width: 22 },
        { key: 'room', ...heading('classes.room'), width: 12 },
      ];
      const classId =
        filters.classId ??
        classes.find((item) => item.academicYearId === filters.academicYearId)?.id ??
        '';
      const periods = db.school()?.periods ?? [];
      const periodMap = new Map(periods.map((period) => [period.id, period]));
      const rows = db
        .list('scheduleEntries')
        .filter(
          (entry) => entry.academicYearId === filters.academicYearId && entry.classId === classId,
        )
        .sort(
          (a, b) =>
            a.dayOfWeek - b.dayOfWeek ||
            (periodMap.get(a.periodId)?.startTime ?? '').localeCompare(
              periodMap.get(b.periodId)?.startTime ?? '',
            ),
        )
        .map((entry) => {
          const period = periodMap.get(entry.periodId);
          return {
            day: t(`weekdays.short.${entry.dayOfWeek}`),
            period: period
              ? `${period.startTime}–${scheduleSpan(entry, periods)?.endTime ?? period.endTime}`
              : '',
            subject: (() => {
              const subject = entry.subjectId ? subjectMap.get(entry.subjectId) : null;
              return subject ? (language === 'km' ? subject.nameKm : subject.nameEn) : '';
            })(),
            teacher: entry.teacherId ? (teacherMap.get(entry.teacherId)?.khmerName ?? '') : '',
            room: entry.room,
          };
        });
      return {
        ...base,
        title: t('reports.classTimetable'),
        subtitle: `${base.subtitle} · ${className(classId)}`,
        columns,
        rows,
      };
    }

    case 'transferHistory': {
      const columns: ExportColumn[] = [
        { key: 'code', ...heading('students.code'), width: 14 },
        { key: 'student', ...heading('students.title'), width: 24 },
        { key: 'year', ...heading('years.title'), width: 14 },
        { key: 'grade', ...heading('classes.grade'), width: 10 },
        { key: 'class', ...heading('classes.fullName'), width: 12 },
        { key: 'ended', ...heading('students.endedAt'), width: 14 },
        { key: 'outcome', ...heading('yearEnd.outcome'), width: 16 },
      ];
      const rows = enrollments
        .filter(
          (item) =>
            item.academicYearId === filters.academicYearId &&
            inFilteredClass(item.classId) &&
            isGradeMatch(item.gradeNumber) &&
            (item.status === 'TRANSFERRED' || item.status === 'WITHDRAWN'),
        )
        .map((item) => ({
          code: studentMap.get(item.studentId)?.studentCode ?? '',
          student: studentMap.get(item.studentId)?.khmerName ?? '',
          year:
            db.list('academicYears').find((academicYear) => academicYear.id === item.academicYearId)
              ?.label ?? '',
          grade: gradeLabel(item.gradeNumber, language),
          class: className(item.classId),
          ended: item.endedAt ? formatDate(item.endedAt, language) : '',
          outcome: item.outcome
            ? t(`yearEnd.outcomes.${item.outcome}`)
            : t(`status.${item.status}`),
        }));
      return { ...base, title: t('reports.transferHistory'), columns, rows };
    }

    case 'promotionSummary': {
      const columns: ExportColumn[] = [
        { key: 'student', ...heading('students.title'), width: 24 },
        { key: 'from', ...heading('yearEnd.selectYear'), width: 20 },
        { key: 'outcome', ...heading('yearEnd.outcome'), width: 16 },
        { key: 'to', ...heading('yearEnd.nextGrade'), width: 20 },
      ];
      const rows = db
        .list('promotionDecisions')
        .filter(
          (decision) =>
            decision.fromAcademicYearId === filters.academicYearId &&
            inFilteredClass(decision.fromClassId) &&
            isGradeMatch(decision.fromGrade),
        )
        .map((decision) => ({
          student: studentMap.get(decision.studentId)?.khmerName ?? '',
          from: `${gradeLabel(decision.fromGrade, language)} · ${className(decision.fromClassId)}`,
          outcome: t(`yearEnd.outcomes.${decision.outcome}`),
          to:
            decision.toGrade != null
              ? `${gradeLabel(decision.toGrade, language)} · ${className(decision.toClassId)} · ${
                  db.list('academicYears').find((item) => item.id === decision.toAcademicYearId)
                    ?.label ?? ''
                }`
              : '—',
        }));
      return { ...base, title: t('reports.promotionSummary'), columns, rows };
    }

    default:
      return { ...base, title: t('reports.title'), columns: [], rows: [] };
  }
}
