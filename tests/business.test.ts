import { describe, expect, it } from 'vitest';
import {
  createAttendance,
  createClass,
  createStudent,
  createTestWorkspace,
  enroll,
  NEXT_YEAR_END,
  NEXT_YEAR_START,
} from './helpers';
import { countSchoolDays, findStudentDuplicates, isExpectedSchoolDay } from '@/services/db/rules';
import { applySickReportAttendance, applyLeaveAttendance } from '@/services/attendance-integration';
import { applyYearEnd } from '@/services/year-end';
import { PermissionError, RuleViolationError } from '@/services/db/errors';
import {
  loadAddressDataset,
  setProvince,
  setDistrict,
  getDistricts,
  getCommunes,
  emptyAddress,
  isAddressCascadeValid,
} from '@/data/cambodia';
import type { Actor } from '@/services/db/repository';

describe('workspace setup', () => {
  it('creates the school, academic year, Admin account and starter subjects', async () => {
    const { db, yearId, schoolId, adminUserId } = await createTestWorkspace();
    expect(db.school()?.id).toBe(schoolId);
    expect(db.school()?.currentAcademicYearId).toBe(yearId);
    const admin = db.list('users').find((user) => user.id === adminUserId);
    expect(admin?.role).toBe('ADMIN');
    expect(admin?.status).toBe('ACTIVE');
    expect(db.list('subjects').length).toBeGreaterThan(5);
    expect(db.school()?.periods.length).toBeGreaterThan(5);
  });

  it('rejects overlapping academic years but accepts a following one', async () => {
    const { db } = await createTestWorkspace();
    await expect(
      db.repos.academicYears.create({
        label: '2026–2026',
        startDate: '2026-02-01',
        endDate: '2026-06-30',
        status: 'PLANNED',
        terms: [],
        notes: '',
      }),
    ).rejects.toBeInstanceOf(RuleViolationError);

    const next = await db.repos.academicYears.create({
      label: '2026–2027',
      startDate: NEXT_YEAR_START,
      endDate: NEXT_YEAR_END,
      status: 'PLANNED',
      terms: [
        {
          id: crypto.randomUUID(),
          nameKm: 'ឆមាសទី១',
          nameEn: 'Semester 1',
          startDate: NEXT_YEAR_START,
          endDate: '2026-12-31',
        },
      ],
      notes: '',
    });
    expect(next.label).toBe('2026–2027');
  });
});

describe('student records', () => {
  it('detects duplicate student codes and duplicate identities', async () => {
    const { db } = await createTestWorkspace();
    const first = await createStudent(db, { studentCode: 'TST-001' });
    const duplicate = findStudentDuplicates(db.list('students'), {
      id: 'other',
      khmerName: first.khmerName,
      dateOfBirth: first.dateOfBirth,
      studentCode: 'TST-999',
    });
    expect(duplicate.identity).toHaveLength(1);

    await expect(createStudent(db, { studentCode: 'TST-001' })).rejects.toBeInstanceOf(
      RuleViolationError,
    );
    await expect(
      createStudent(db, { khmerName: first.khmerName, dateOfBirth: first.dateOfBirth }),
    ).rejects.toThrow(/already exists/i);
  });

  it('keeps revision and sync metadata consistent', async () => {
    const { db } = await createTestWorkspace();
    const student = await createStudent(db);
    expect(student.revision).toBe(1);
    expect(student.syncedRevision).toBe(0);
    const updated = await db.repos.students.update(student.id, { englishName: 'Updated Name' });
    expect(updated.revision).toBe(2);
    expect(updated.englishName).toBe('Updated Name');
    expect((await db.repos.students.all()).find((item) => item.id === student.id)?.revision).toBe(
      2,
    );
  });
});

describe('classes and enrollment', () => {
  it('prevents duplicate class letters inside a year and validates A–Z labels', async () => {
    const { db, yearId } = await createTestWorkspace();
    await createClass(db, yearId, { gradeNumber: 5, label: 'A' });
    await expect(createClass(db, yearId, { gradeNumber: 5, label: 'A' })).rejects.toThrow(
      /already exists/i,
    );
    await expect(createClass(db, yearId, { gradeNumber: 5, label: 'AA' })).rejects.toBeTruthy();
    // Same letter in a different grade is allowed.
    await expect(createClass(db, yearId, { gradeNumber: 6, label: 'A' })).resolves.toBeTruthy();
  });

  it('refuses two active enrollments for the same student and year', async () => {
    const { db, yearId } = await createTestWorkspace();
    const student = await createStudent(db);
    const schoolClass = await createClass(db, yearId);
    await enroll(db, student.id, yearId, 5, schoolClass.id);
    await expect(enroll(db, student.id, yearId, 5, schoolClass.id)).rejects.toThrow(
      /already enrolled/i,
    );
  });
});

describe('attendance', () => {
  it('requires a reason for absences and prevents duplicate records', async () => {
    const { db, yearId } = await createTestWorkspace();
    const student = await createStudent(db);
    const schoolClass = await createClass(db, yearId);
    await enroll(db, student.id, yearId, 5, schoolClass.id);

    await expect(
      createAttendance(db, {
        studentId: student.id,
        classId: schoolClass.id,
        academicYearId: yearId,
        date: '2026-01-07',
        status: 'ABSENT',
      }),
    ).rejects.toThrow(/reason is required/i);

    const record = await createAttendance(db, {
      studentId: student.id,
      classId: schoolClass.id,
      academicYearId: yearId,
      date: '2026-01-07',
      status: 'ABSENT',
      reason: 'Family emergency',
    });
    expect(record.status).toBe('ABSENT');

    await expect(
      createAttendance(db, {
        studentId: student.id,
        classId: schoolClass.id,
        academicYearId: yearId,
        date: '2026-01-07',
        status: 'PRESENT',
      }),
    ).rejects.toThrow(/already recorded/i);
  });

  it('blocks attendance on configured holidays and counts expected school days', async () => {
    const { db, yearId } = await createTestWorkspace();
    const student = await createStudent(db);
    const schoolClass = await createClass(db, yearId);
    await enroll(db, student.id, yearId, 5, schoolClass.id);
    await db.repos.calendarEvents.create({
      titleKm: 'វត្តអារាម',
      titleEn: 'Public holiday',
      startDate: '2026-01-08',
      endDate: '2026-01-08',
      type: 'PUBLIC_HOLIDAY',
      gradeNumbers: [],
      classIds: [],
      attendanceExpected: false,
      notes: '',
    });

    await expect(
      createAttendance(db, {
        studentId: student.id,
        classId: schoolClass.id,
        academicYearId: yearId,
        date: '2026-01-08',
      }),
    ).rejects.toThrow(/cannot be recorded/i);

    const school = db.school();
    const events = db.list('calendarEvents');
    expect(countSchoolDays('2026-01-05', '2026-01-11', school, events)).toBe(5);
    expect(isExpectedSchoolDay('2026-01-11', school, events)).toBe(false); // Sunday
    expect(isExpectedSchoolDay('2026-01-08', school, events)).toBe(false); // holiday
    expect(isExpectedSchoolDay('2026-01-07', school, events)).toBe(true);
  });
});

describe('sick reports and leave', () => {
  it('creates sick attendance only on school days', async () => {
    const { db, yearId } = await createTestWorkspace();
    const student = await createStudent(db);
    const schoolClass = await createClass(db, yearId);
    await enroll(db, student.id, yearId, 5, schoolClass.id);
    const report = await db.repos.sickReports.create({
      studentId: student.id,
      startDate: '2026-01-09',
      endDate: '2026-01-11',
      reason: 'Influenza',
      guardianNotified: true,
      guardianNotifiedAt: new Date().toISOString(),
      attachmentFileIds: [],
      approvalStatus: 'APPROVED',
      approvedBy: 'admin',
      approvedAt: new Date().toISOString(),
      approvalNote: '',
      linkedAttendanceIds: [],
      restrictedNotes: 'Restricted medical note',
    });

    const result = await applySickReportAttendance(db, report);
    expect(result.written).toBe(2); // Friday + Saturday, Sunday skipped
    expect(result.errors).toHaveLength(0);
    const records = db.list('attendance').filter((item) => item.studentId === student.id);
    expect(records.every((item) => item.status === 'SICK')).toBe(true);
    expect(records.some((item) => item.date === '2026-01-11')).toBe(false);
  });

  it('applies approved leave as excused attendance', async () => {
    const { db, yearId } = await createTestWorkspace();
    const student = await createStudent(db);
    const schoolClass = await createClass(db, yearId);
    await enroll(db, student.id, yearId, 5, schoolClass.id);
    const request = await db.repos.leaveRequests.create({
      studentId: student.id,
      leaveType: 'FAMILY',
      startDate: '2026-01-12',
      endDate: '2026-01-13',
      reason: 'Family wedding',
      guardianName: 'Guardian',
      guardianPhone: '012345678',
      attachmentFileIds: [],
      status: 'APPROVED',
      history: [],
      linkedAttendanceIds: [],
    });
    const result = await applyLeaveAttendance(db, request);
    expect(result.written).toBe(2);
    const records = db.list('attendance').filter((item) => item.leaveRequestId === request.id);
    expect(records).toHaveLength(2);
    expect(records[0]?.status).toBe('EXCUSED_LEAVE');
  });
});

describe('staff accounts', () => {
  it('enforces permissions below the UI layer', async () => {
    const { db, actor, yearId } = await createTestWorkspace();
    await createClass(db, yearId);

    const staff: Actor = {
      id: 'staff-1',
      email: 'staff@example.com',
      displayName: 'Staff',
      role: 'STAFF',
      permissions: ['STUDENT_VIEW', 'CLASS_VIEW'],
    };
    db.actor = staff;
    expect(db.repos.students.all()).toHaveLength(0);
    await expect(createStudent(db)).rejects.toBeInstanceOf(PermissionError);

    db.actor = actor;
    expect(db.repos.students.all()).toHaveLength(0);
  });

  it('rejects a Staff account without permissions and protects the last Admin', async () => {
    const { db, adminUserId } = await createTestWorkspace();
    await expect(
      db.repos.users.create({
        email: 'staff2@example.com',
        googleSub: '',
        displayName: 'Staff Two',
        role: 'STAFF',
        permissions: [],
        status: 'ACTIVE',
        lastLoginAt: null,
        phone: '',
        staffMemberId: null,
        notes: '',
      }),
    ).rejects.toThrow(/permission/i);

    await expect(db.repos.users.update(adminUserId, { status: 'SUSPENDED' })).rejects.toThrow(
      /at least one active Admin/i,
    );
  });
});

describe('timetable and assignments', () => {
  it('prevents teacher double-booking and weekend lessons', async () => {
    const { db, yearId } = await createTestWorkspace();
    const schoolClass = await createClass(db, yearId);
    const teacher = await db.repos.teachers.create({
      teacherCode: 'T-1',
      khmerName: 'គ្រូ សុខ',
      englishName: 'Teacher Sok',
      gender: 'MALE',
      dateOfBirth: '1990-01-01',
      phone: '012345678',
      email: '',
      address: emptyAddress(),
      photoFileId: null,
      employmentStatus: 'ACTIVE',
      joiningDate: '2020-01-01',
      subjectIds: [],
      notes: '',
    });
    const subject = db.list('subjects')[0]!;
    await db.repos.teachers.update(teacher.id, { subjectIds: [subject.id] });
    const period = db.school()!.periods[0]!;

    await db.repos.teachingAssignments.create({
      teacherId: teacher.id,
      subjectId: subject.id,
      classId: schoolClass.id,
      academicYearId: yearId,
      startDate: '2026-01-05',
      endDate: null,
      notes: '',
    });
    await expect(
      db.repos.teachingAssignments.create({
        teacherId: teacher.id,
        subjectId: subject.id,
        classId: schoolClass.id,
        academicYearId: yearId,
        startDate: '2026-02-01',
        endDate: null,
        notes: '',
      }),
    ).rejects.toThrow(/already covers/i);

    await db.repos.scheduleEntries.create({
      classId: schoolClass.id,
      academicYearId: yearId,
      dayOfWeek: 1,
      periodId: period.id,
      subjectId: subject.id,
      teacherId: teacher.id,
      room: '101',
      note: '',
    });
    await expect(
      db.repos.scheduleEntries.create({
        classId: schoolClass.id,
        academicYearId: yearId,
        dayOfWeek: 1,
        periodId: period.id,
        subjectId: subject.id,
        teacherId: null,
        room: '',
        note: '',
      }),
    ).rejects.toThrow(/already used/i);
    await expect(
      db.repos.scheduleEntries.create({
        classId: schoolClass.id,
        academicYearId: yearId,
        dayOfWeek: 7,
        periodId: period.id,
        subjectId: subject.id,
        teacherId: null,
        room: '',
        note: '',
      }),
    ).rejects.toThrow(/school week/i);
  });
});

describe('year-end transition', () => {
  it('promotes students once and creates the next-year enrollment', async () => {
    const { db, yearId } = await createTestWorkspace();
    const nextYear = await db.repos.academicYears.create({
      label: '2026–2027',
      startDate: NEXT_YEAR_START,
      endDate: NEXT_YEAR_END,
      status: 'PLANNED',
      terms: [],
      notes: '',
    });
    const student = await createStudent(db);
    const schoolClass = await createClass(db, yearId);
    await enroll(db, student.id, yearId, 5, schoolClass.id);

    const result = await applyYearEnd(db, {
      academicYearId: yearId,
      nextAcademicYearId: nextYear.id,
      decisions: [
        {
          studentId: student.id,
          fromGrade: 5,
          fromClassId: schoolClass.id,
          outcome: 'PROMOTED',
          toGrade: 6,
          toClassId: null,
          note: '',
        },
      ],
    });
    expect(result.summary.promoted).toBe(1);

    const enrollments = db
      .list('studentEnrollments')
      .filter((item) => item.studentId === student.id);
    expect(enrollments).toHaveLength(2);
    expect(enrollments.find((item) => item.academicYearId === yearId)?.status).toBe('COMPLETED');
    expect(enrollments.find((item) => item.academicYearId === nextYear.id)?.gradeNumber).toBe(6);
    expect(db.list('students').find((item) => item.id === student.id)?.status).toBe('ACTIVE');
    expect(db.list('academicYears').find((item) => item.id === yearId)?.status).toBe('CLOSED');

    await expect(
      applyYearEnd(db, {
        academicYearId: yearId,
        nextAcademicYearId: nextYear.id,
        decisions: [],
      }),
    ).rejects.toThrow();
  });

  it('graduates Grade 12 students without creating a new enrollment', async () => {
    const { db, yearId } = await createTestWorkspace();
    const student = await createStudent(db, { khmerName: 'សុខ សុភក្ត្រ', studentCode: 'TST-12' });
    const schoolClass = await createClass(db, yearId, { gradeNumber: 12, label: 'A' });
    await enroll(db, student.id, yearId, 12, schoolClass.id);

    const result = await applyYearEnd(db, {
      academicYearId: yearId,
      nextAcademicYearId: null,
      decisions: [
        {
          studentId: student.id,
          fromGrade: 12,
          fromClassId: schoolClass.id,
          outcome: 'GRADUATED',
          toGrade: null,
          toClassId: null,
          note: '',
        },
      ],
    });
    expect(result.summary.graduated).toBe(1);
    expect(db.list('students').find((item) => item.id === student.id)?.status).toBe('GRADUATED');
    expect(
      db.list('studentEnrollments').filter((item) => item.studentId === student.id),
    ).toHaveLength(1);
  });
});

describe('Cambodia address dataset', () => {
  it('contains the full administrative hierarchy and cascades safely', async () => {
    const dataset = await loadAddressDataset();
    expect(dataset.counts.provinces).toBe(25);
    expect(dataset.counts.districts).toBe(203);
    expect(dataset.counts.communes).toBe(1646);
    expect(dataset.counts.villages).toBe(14372);
    expect(dataset.provinces.some((province) => province.en.includes('Phnom Penh'))).toBe(true);

    const phnomPenh = dataset.provinces.find((province) => province.en.includes('Phnom Penh'))!;
    expect(getDistricts(dataset, phnomPenh.code).length).toBeGreaterThan(5);
    const district = getDistricts(dataset, phnomPenh.code)[0]!;
    const commune = getCommunes(dataset, phnomPenh.code, district.code)[0]!;

    let address = setProvince(dataset, emptyAddress(), phnomPenh.code);
    address = setDistrict(dataset, address, district.code);
    address = { ...address, communeCode: commune.code };
    expect(isAddressCascadeValid(dataset, address)).toBe(true);

    const changed = setProvince(dataset, address, dataset.provinces[0]!.code);
    expect(changed.districtCode).toBe('');
    expect(changed.communeCode).toBe('');
    expect(changed.villageCode).toBe('');
    expect(changed.datasetVersion).toBe(dataset.version);
  });
});
