import { uuid } from '@/lib/id';
import {
  addDaysOnly,
  cambodiaToday,
  enumerateDates,
  isoWeekday,
  isValidDateOnly,
} from '@/lib/date';
import { loadAddressDataset, type AddressDataset } from '@/data/cambodia';
import type { SchoolDatabase } from '@/services/db/database';
import { isExpectedSchoolDay } from '@/services/db/rules';
import type { CambodiaAddress, EntityOf } from '@/types/domain';
import { emptyAddress } from '@/data/cambodia';

/**
 * Synthetic demonstration data. Every record is prefixed DEMO and carries an
 * explicit "synthetic" note. Never use this for real student information.
 */
const NOTE = 'SYNTHETIC DEMO RECORD — generated for evaluation. Not a real person.';

const NAMES: { km: string; en: string; gender: 'MALE' | 'FEMALE' }[] = [
  { km: 'សុខ ដារា', en: 'Sok Dara', gender: 'MALE' },
  { km: 'ចាន់ សុភា', en: 'Chan Sophea', gender: 'FEMALE' },
  { km: 'លី ម៉េងហួរ', en: 'Ly Meng Hour', gender: 'MALE' },
  { km: 'ហ៊ុន ស្រីនី', en: 'Hun Sreyny', gender: 'FEMALE' },
  { km: 'គង់ វិចិត្រ', en: 'Kong Vichet', gender: 'MALE' },
  { km: 'ម៉ៅ សុជាតា', en: 'Mao Socheata', gender: 'FEMALE' },
  { km: 'អ៊ុក រិទ្ធី', en: 'Ouk Rithey', gender: 'MALE' },
  { km: 'ព្រាប ចន្ថា', en: 'Preap Chantha', gender: 'FEMALE' },
  { km: 'ស៊ីម បូរ៉ា', en: 'Sim Bora', gender: 'MALE' },
  { km: 'ទឹក ស្រីម៉ៅ', en: 'Toek Sreymao', gender: 'FEMALE' },
  { km: 'កែវ សុវណ្ណ', en: 'Keo Sovann', gender: 'MALE' },
  { km: 'ញ៉ែម សុគន្ធ', en: 'Nhem Sokunthea', gender: 'FEMALE' },
  { km: 'ភូ សំណាង', en: 'Phou Samnang', gender: 'MALE' },
  { km: 'សេង មុនី', en: 'Seng Mony', gender: 'FEMALE' },
  { km: 'សៅ វណ្ណៈ', en: 'Sao Vannak', gender: 'MALE' },
  { km: 'ឡុង សុជាតិ', en: 'Long Socheat', gender: 'FEMALE' },
  { km: 'ហេង ពិសិដ្ឋ', en: 'Heng Piseth', gender: 'MALE' },
  { km: 'មាស ស្រីពៅ', en: 'Meas Sreypov', gender: 'FEMALE' },
  { km: 'រស់ ចំរើន', en: 'Ros Chamroeun', gender: 'MALE' },
  { km: 'យិន សុភាព', en: 'Yin Sopha', gender: 'FEMALE' },
  { km: 'ធន់ សុវណ្ណារិទ្ធ', en: 'Thun Sovannarith', gender: 'MALE' },
  { km: 'ជា ម៉ាលីស', en: 'Chea Malis', gender: 'FEMALE' },
  { km: 'ប៊ុន សំអាត', en: 'Bun Sam Ath', gender: 'MALE' },
  { km: 'ស៊ុន ដានី', en: 'Sun Dany', gender: 'FEMALE' },
  { km: 'វ៉ាន់ សុខហេង', en: 'Van Sokheng', gender: 'MALE' },
  { km: 'អ៊ាង ស្រីលក្ខណ៍', en: 'Eang Sreylak', gender: 'FEMALE' },
];

const TEACHERS = [
  { km: 'លឹម សុខុន', en: 'Lim Sokhun', gender: 'MALE' as const },
  { km: 'ម៉ែន សុជាតា', en: 'Men Socheata', gender: 'FEMALE' as const },
  { km: 'ហ៊ឹម សំបូរ', en: 'Him Sambor', gender: 'MALE' as const },
  { km: 'គួច ម៉ារី', en: 'Kouch Mary', gender: 'FEMALE' as const },
  { km: 'ហួត វីរៈ', en: 'Huot Virak', gender: 'MALE' as const },
  { km: 'ស្រ៊ុន សុភ័ក្ត្រ', en: 'Srun Sopheak', gender: 'FEMALE' as const },
];

const CLASS_SPECS = [
  ...Array.from({ length: 13 }, (_, grade) => ({ grade, label: 'A', room: `DEMO-G${grade}-01` })),
  { grade: 7, label: 'B', room: 'DEMO-G7-02' },
];

function unusedDemoCode(codes: string[], prefix: string, digits: number): string {
  const used = new Set(codes.map((code) => code.toUpperCase()));
  let number = 1;
  while (used.has(`${prefix}${String(number).padStart(digits, '0')}`)) number += 1;
  return `${prefix}${String(number).padStart(digits, '0')}`;
}

function pickAddress(dataset: AddressDataset): CambodiaAddress {
  const province = dataset.provinces.find((p) => p.code === '12') ?? dataset.provinces[0];
  const district = province?.districts[0];
  const commune = district?.communes[0];
  const village = commune?.villages[0];
  const base = emptyAddress(dataset.version);
  return {
    ...base,
    provinceCode: province?.code ?? '',
    districtCode: district?.code ?? '',
    communeCode: commune?.code ?? '',
    villageCode: village?.code ?? '',
    houseNumber: '12',
    street: 'Street 271',
    snapshot: {
      provinceKm: province?.km ?? '',
      provinceEn: province?.en ?? '',
      districtKm: district?.km ?? '',
      districtEn: district?.en ?? '',
      communeKm: commune?.km ?? '',
      communeEn: commune?.en ?? '',
      villageKm: village?.km ?? '',
      villageEn: village?.en ?? '',
    },
  };
}

export async function loadDemoData(
  db: SchoolDatabase,
  options: { allowExisting?: boolean } = {},
): Promise<{
  students: number;
  teachers: number;
  classes: number;
  attendance: number;
}> {
  const school = db.school();
  const settings = db.settings();
  const year = db
    .list('academicYears')
    .find((candidate) => candidate.id === school?.currentAcademicYearId && !candidate.deleted);
  if (!school || !settings || !year) {
    throw new Error('Create the school and an academic year before loading demonstration data.');
  }
  if (!options.allowExisting && db.list('students').some((student) => !student.deleted)) {
    throw new Error('Demonstration data can only be loaded into an empty student list.');
  }
  const dataset = await loadAddressDataset();
  const address = pickAddress(dataset);
  const subjects = db.list('subjects');
  if (subjects.length === 0) throw new Error('Create subjects before loading demonstration data.');

  const today = cambodiaToday();

  // Teachers
  const teacherIds: string[] = [];
  for (let index = 0; index < TEACHERS.length; index += 1) {
    const spec = TEACHERS[index]!;
    const code = unusedDemoCode(
      db.list('teachers').map((item) => item.teacherCode),
      'DEMO-T',
      3,
    );
    const teacher = await db.repos.teachers.create({
      teacherCode: code,
      khmerName: spec.km,
      englishName: spec.en,
      gender: spec.gender,
      dateOfBirth: `${1985 + index}-0${(index % 9) + 1}-${String(10 + (index % 9)).padStart(2, '0')}`,
      phone: `010 900 ${String(100 + index)}`,
      email: `${code.toLowerCase()}@example.invalid`,
      address,
      photoFileId: null,
      employmentStatus: 'ACTIVE',
      joiningDate: '2019-09-01',
      subjectIds: [
        ...new Set([
          ...CLASS_SPECS.filter((_, classIndex) => classIndex % TEACHERS.length === index).flatMap(
            (spec) => {
              const subject = subjects.find((item) => item.gradeNumbers.includes(spec.grade));
              return subject ? [subject.id] : [];
            },
          ),
          ...subjects.slice(index, index + 2).map((subject) => subject.id),
        ]),
      ].slice(0, 2),
      notes: NOTE,
    });
    teacherIds.push(teacher.id);
  }

  // Classes
  const classIds: { id: string; grade: number; label: string }[] = [];
  for (let index = 0; index < CLASS_SPECS.length; index += 1) {
    const spec = CLASS_SPECS[index]!;
    const teacherId = teacherIds[index % teacherIds.length]!;
    const created = await db.repos.classes.create({
      label:
        Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').find(
          (label) =>
            !db
              .list('classes')
              .some(
                (item) =>
                  !item.deleted &&
                  item.academicYearId === year.id &&
                  item.gradeNumber === spec.grade &&
                  item.label === label,
              ),
        ) ?? spec.label,
      gradeNumber: spec.grade,
      academicYearId: year.id,
      room: spec.room,
      capacity: 45,
      homeroomTeacherId: teacherId,
      status: 'ACTIVE',
      notes: NOTE,
    });
    classIds.push({ id: created.id, grade: spec.grade, label: spec.label });
    await db.repos.homeroomAssignments.create({
      teacherId,
      classId: created.id,
      academicYearId: year.id,
      startDate: year.startDate,
      endDate: null,
      notes: NOTE,
    });
  }

  // Students and enrollments
  let createdStudents = 0;
  const createdIds = new Set<string>();
  for (let index = 0; index < 26; index += 1) {
    const name = NAMES[index]!;
    const targetClass = classIds[index % classIds.length]!;
    const birthYear = Number(today.slice(0, 4)) - targetClass.grade - 6;
    const student = await db.repos.students.create({
      studentCode: unusedDemoCode(
        db.list('students').map((item) => item.studentCode),
        'DEMO-S',
        4,
      ),
      khmerName: `${name.km} (សាកល្បង)`,
      englishName: `${name.en} (Preview)`,
      gender: name.gender,
      dateOfBirth: `${birthYear}-0${(index % 9) + 1}-${String((index % 20) + 1).padStart(2, '0')}`,
      placeOfBirth: address.snapshot.provinceKm,
      nationality: 'Khmer',
      address,
      photoFileId: null,
      enrollmentDate: year.startDate,
      status: 'ACTIVE',
      notes: NOTE,
      documentFileIds: [],
      emergencyContacts: [],
    });
    createdIds.add(student.id);
    await db.repos.studentEnrollments.create({
      studentId: student.id,
      academicYearId: year.id,
      gradeNumber: targetClass.grade,
      classId: targetClass.id,
      status: 'ACTIVE',
      enrolledAt: year.startDate,
      endedAt: null,
      outcome: null,
      notes: NOTE,
    });
    const guardian = await db.repos.guardians.create({
      khmerName: `អាណាព្យាបាល ${name.km}`,
      englishName: `Guardian of ${name.en}`,
      gender: null,
      phone: `010 800 ${String(200 + index)}`,
      alternatePhone: '',
      occupation: 'Demo occupation',
      hasSeparateAddress: false,
      address,
      notes: NOTE,
      photoFileId: null,
    });
    await db.repos.studentGuardians.create({
      studentId: student.id,
      guardianId: guardian.id,
      relationship: index % 2 === 0 ? 'MOTHER' : 'FATHER',
      isPrimary: true,
      isEmergency: true,
      priority: 1,
      notes: NOTE,
    });
    createdStudents += 1;
  }

  // Teaching assignments
  for (let index = 0; index < classIds.length; index += 1) {
    const teacherId = teacherIds[index % teacherIds.length]!;
    const targetClass = classIds[index]!;
    const subject = subjects.find((candidate) =>
      candidate.gradeNumbers.includes(targetClass.grade),
    );
    if (!subject) continue;
    await db.repos.teachingAssignments.create({
      teacherId,
      subjectId: subject.id,
      classId: targetClass.id,
      academicYearId: year.id,
      startDate: year.startDate,
      endDate: null,
      notes: NOTE,
    });
  }

  // One lesson per class on each school weekday, with distinct teacher/time slots.
  const lessons = school.periods.filter((period) => !period.isBreak);
  for (const day of school.schoolDays)
    for (const [index, targetClass] of classIds.entries()) {
      const teacherId = teacherIds[index % teacherIds.length]!;
      const subject = subjects.find((item) => item.gradeNumbers.includes(targetClass.grade));
      const period = lessons[Math.floor(index / teacherIds.length)];
      if (!subject || !period) continue;
      const room = db.read('classes', targetClass.id)?.room ?? '';
      await db.repos.scheduleEntries.create({
        classId: targetClass.id,
        academicYearId: year.id,
        dayOfWeek: day,
        periodId: period.id,
        subjectId: subject.id,
        teacherId,
        room,
        note: NOTE,
      });
    }

  // Attendance for the last 8 school days
  let attendanceCount = 0;
  const students = db
    .list('students')
    .filter((student) => !student.deleted && createdIds.has(student.id));
  const enrollments = db
    .list('studentEnrollments')
    .filter((item) => !item.deleted && item.status === 'ACTIVE');
  const attendanceDates: string[] = [];
  for (let offset = 0; offset <= 30 && attendanceDates.length < 8; offset += 1) {
    const date = addDaysOnly(today, -offset);
    if (date < year.startDate || date > year.endDate) continue;
    if (!school.schoolDays.includes(isoWeekday(date))) continue;
    if (!isExpectedSchoolDay(date, school, db.list('calendarEvents'))) continue;
    attendanceDates.push(date);
  }
  for (const date of attendanceDates.reverse()) {
    for (let index = 0; index < students.length; index += 1) {
      const student = students[index]!;
      const enrollment = enrollments.find((item) => item.studentId === student.id);
      if (!enrollment?.classId) continue;
      if (date === today && index % 4 === 0) continue;
      const status =
        index % 17 === 0
          ? 'ABSENT'
          : index % 23 === 0
            ? 'SICK'
            : index % 13 === 0
              ? 'LATE'
              : 'PRESENT';
      await db.repos.attendance.create({
        studentId: student.id,
        classId: enrollment.classId,
        academicYearId: year.id,
        date,
        sessionId: 'morning',
        periodId: null,
        status,
        reason:
          status === 'ABSENT'
            ? 'Demo: family matter'
            : status === 'SICK'
              ? 'Demo: fever'
              : status === 'LATE'
                ? 'Demo: traffic'
                : '',
        authorizationDetails: '',
        note: NOTE,
        sickReportId: null,
        leaveRequestId: null,
      });
      attendanceCount += 1;
    }
  }

  // Sick report and approved leave for the first two students
  const sickStudent = students[0];
  const leaveStudent = students[1];
  if (sickStudent) {
    const start = addDaysOnly(today, -3);
    const end = addDaysOnly(today, -2);
    await db.repos.sickReports.create({
      studentId: sickStudent.id,
      startDate: start,
      endDate: end,
      reason: 'Demo only: influenza-like symptoms',
      guardianNotified: true,
      guardianNotifiedAt: new Date().toISOString(),
      attachmentFileIds: [],
      approvalStatus: 'APPROVED',
      approvedBy: db.actor?.id ?? null,
      approvedAt: new Date().toISOString(),
      approvalNote: 'Demo approval',
      linkedAttendanceIds: [],
      restrictedNotes: 'Synthetic medical note for demonstration only.',
    });
  }
  if (leaveStudent) {
    const start = addDaysOnly(today, 2);
    const end = addDaysOnly(today, 3);
    await db.repos.leaveRequests.create({
      studentId: leaveStudent.id,
      leaveType: 'FAMILY',
      startDate: start,
      endDate: end,
      reason: 'Demo only: family ceremony',
      guardianName: 'Demo guardian',
      guardianPhone: '010 800 200',
      attachmentFileIds: [],
      status: 'PENDING',
      history: [
        {
          at: new Date().toISOString(),
          by: db.actor?.email ?? 'demo',
          action: 'CREATED',
          note: NOTE,
        },
      ],
      linkedAttendanceIds: [],
    });
  }

  // Calendar events (synthetic, clearly marked)
  const holidayStart = addDaysOnly(today, 25);
  await db.repos.calendarEvents.create({
    titleKm: 'ថ្ងៃឈប់សម្រាកសាកល្បង',
    titleEn: 'Demo school holiday',
    startDate: holidayStart,
    endDate: addDaysOnly(holidayStart, 2),
    type: 'SCHOOL_VACATION',
    gradeNumbers: [],
    classIds: [],
    attendanceExpected: false,
    notes: `${NOTE} Synthetic closure used to demonstrate the calendar.`,
  });
  const closure = addDaysOnly(today, -10);
  if (school.schoolDays.includes(isoWeekday(closure))) {
    await db.repos.calendarEvents.create({
      titleKm: 'ការបិទសាលាសាកល្បង',
      titleEn: 'Demo special closure',
      startDate: closure,
      endDate: closure,
      type: 'SPECIAL_CLOSURE',
      gradeNumbers: [],
      classIds: [],
      attendanceExpected: false,
      notes: NOTE,
    });
  }

  await db.appendAudit({
    action: 'SETTINGS_UPDATE',
    entityType: 'school',
    entityId: school.id,
    summary: `Loaded synthetic demonstration data (${createdStudents} students)`,
  });

  return {
    students: createdStudents,
    teachers: teacherIds.length,
    classes: classIds.length,
    attendance: attendanceCount,
  };
}

/** Utility for tests and the calendar: list dates that are school days. */
export function demoWindow(days = 7): string[] {
  return enumerateDates(addDaysOnly(cambodiaToday(), -days), cambodiaToday()).filter(
    (date) => isValidDateOnly(date) && isoWeekday(date) <= 6,
  );
}

export function demoStudentIds(db: SchoolDatabase): string[] {
  return db
    .list('students')
    .filter((student) => !student.deleted && student.notes.startsWith('SYNTHETIC'))
    .map((student) => student.id);
}

export type DemoStudent = EntityOf<'students'>;
export function syntheticId(): string {
  return uuid();
}
