import { describe, expect, it } from 'vitest';
import { createClass, createStudent, createTestWorkspace, enroll } from './helpers';
import { emptyAddress } from '@/data/cambodia';
import { gradeLabel, classLabel } from '@/lib/school-labels';
import { khmerLunarDate, khmerGregorianDate } from '@/lib/khmer-calendar';
import { subjectColor } from '@/lib/subject-colors';
import { rankScores, rankLabel } from '@/services/student-ranking';
import { canConfigureClass, saveClassAssessmentPeriods } from '@/services/class-academics';
import { buildReport } from '@/services/reports/report-builder';
import { exportFullSchool } from '@/services/exports/export';
import { isExpectedSchoolDay } from '@/services/db/rules';
import { uuid } from '@/lib/id';
import type { ClassAssessmentPeriod } from '@/types/domain';

const translate = (key: string) => key;
const semester = (patch: Partial<ClassAssessmentPeriod> = {}): ClassAssessmentPeriod => ({
  id: uuid(),
  kind: 'SEMESTER',
  nameKm: 'ឆមាសទី១',
  nameEn: 'Semester 1',
  startDate: '2026-01-05',
  endDate: '2026-02-10',
  ...patch,
});

describe('classroom display and ranking', () => {
  it('labels kindergarten without exposing its internal numeric grade', () => {
    expect(gradeLabel(-3, 'km')).toBe('ថ្នាក់មត្តេយ្យទី១ (KD1)');
    expect(gradeLabel(-3, 'en')).toBe('KD1');
    expect(gradeLabel(-2, 'en')).toBe('KD2');
    expect(gradeLabel(-1, 'en')).toBe('KD3');
    expect(classLabel({ gradeNumber: -3, label: 'A' }, 'en')).toBe('KD1 A');
    expect(classLabel({ gradeNumber: 7, label: 'B' }, 'en')).toBe('7B');
  });
  it('ranks saved results, shares ties and leaves missing scores unranked', () => {
    const result = rankScores([
      { studentId: 'missing', score: null },
      { studentId: 'zero', score: 0 },
      { studentId: 'b', score: 90 },
      { studentId: 'a', score: 90 },
      { studentId: 'c', score: 80 },
    ]);
    expect(result.map(({ studentId, rank }) => [studentId, rank])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 3],
      ['zero', 4],
      ['missing', null],
    ]);
    expect([1, 2, 3, 4, 5, 6, 12].map((rank) => rankLabel(rank, 'en'))).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '5th',
      '6',
      '12',
    ]);
    expect(rankLabel(null, 'en')).toBe('—');
    expect(rankLabel(3, 'km')).toBe('ទី៣');
  });
  it('keeps varied subject colors stable across timetable renders', () => {
    expect(subjectColor('mathematics')).toBe(subjectColor('mathematics'));
    expect(
      new Set(['khmer', 'english', 'math', 'science', 'art', 'sports'].map(subjectColor)).size,
    ).toBeGreaterThan(2);
  });
  it('calculates a known Khmer full moon and rejects invalid dates', () => {
    expect(khmerLunarDate('2025-05-11')).toContain('១៥កើត');
    expect(khmerLunarDate('2025-05-11')).toContain('ពិសាខ');
    expect(khmerLunarDate('2025-05-11', true)).toContain('២៥៦៨');
    expect(khmerLunarDate('2026-02-31')).toBe('');
    // Ministry of Information: https://www.information.gov.kh/articles/202979
    expect(khmerLunarDate('2026-09-28')).toBe('២រោច ភទ្របទ');
    expect(khmerLunarDate('2026-09-28', true)).toContain('២៥៧០');
    expect(khmerGregorianDate('2026-10-29')).toBe('២៩ តុលា ២០២៦');
  });
});

describe('class academic configuration', () => {
  it('allows the assigned homeroom teacher but rejects staff and other teachers', async () => {
    const { db, yearId, actor } = await createTestWorkspace({
      start: '2026-01-01',
      end: '2026-12-31',
    });
    const teacher = await db.repos.teachers.create({
      teacherCode: 'T-1',
      khmerName: 'Teacher',
      email: 'teacher@example.com',
      gender: 'FEMALE',
      joiningDate: '2026-01-01',
      address: emptyAddress('test'),
    });
    const user = await db.repos.users.create({
      email: teacher.email,
      displayName: 'Teacher',
      role: 'TEACHER',
      teacherId: teacher.id,
      permissions: [],
      status: 'ACTIVE',
    });
    const cls = await createClass(db, yearId, { homeroomTeacherId: teacher.id });
    const other = await createClass(db, yearId, { label: 'B' });
    db.actor = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: 'TEACHER',
      permissions: [],
    };
    expect(canConfigureClass(db, cls.id)).toBe(true);
    const period = semester();
    await saveClassAssessmentPeriods(db, cls.id, [period]);
    expect(db.read('classes', cls.id)?.assessmentPeriods).toEqual([period]);
    await expect(saveClassAssessmentPeriods(db, other.id, [semester()])).rejects.toThrow(
      'HOMEROOM_CLASS_CONFIGURE',
    );
    db.actor = { ...db.actor, role: 'STAFF' };
    await expect(saveClassAssessmentPeriods(db, cls.id, [])).rejects.toThrow(
      'HOMEROOM_CLASS_CONFIGURE',
    );
    db.actor = actor;
    await saveClassAssessmentPeriods(db, other.id, [semester()]);
    expect(db.read('classes', other.id)?.assessmentPeriods).toHaveLength(1);
  });
  it('rejects overlapping periods and dates outside the academic year', async () => {
    const { db, yearId } = await createTestWorkspace();
    const cls = await createClass(db, yearId);
    await expect(saveClassAssessmentPeriods(db, cls.id, [semester(), semester()])).rejects.toThrow(
      'cannot overlap',
    );
    await expect(
      saveClassAssessmentPeriods(db, cls.id, [semester({ endDate: '2027-01-01' })]),
    ).rejects.toThrow('inside the academic year');
    await saveClassAssessmentPeriods(db, cls.id, [semester(), semester({ kind: 'TERM' })]);
  });
  it('validates the default attendance session', async () => {
    const { db, yearId } = await createTestWorkspace();
    await expect(createClass(db, yearId, { attendanceSessionId: 'invalid' })).rejects.toThrow(
      'configured attendance session',
    );
    const cls = await createClass(db, yearId, { attendanceSessionId: 'morning' });
    expect(cls.attendanceSessionId).toBe('morning');
  });
});

describe('calendar scope and school-wide access', () => {
  it('applies kindergarten holidays and shows make-up days as school days', async () => {
    const { db } = await createTestWorkspace();
    const event = await db.repos.calendarEvents.create({
      titleKm: 'ឈប់សម្រាក',
      titleEn: 'Kindergarten holiday',
      type: 'SCHOOL_VACATION',
      startDate: '2026-01-06',
      endDate: '2026-01-06',
      gradeNumbers: [0],
      classIds: [],
      attendanceExpected: false,
      notes: '',
    });
    expect(isExpectedSchoolDay('2026-01-06', db.school(), [event], { gradeNumber: 0 })).toBe(false);
    expect(isExpectedSchoolDay('2026-01-06', db.school(), [event], { gradeNumber: 1 })).toBe(true);
    const makeup = await db.repos.calendarEvents.create({
      titleKm: 'រៀនបន្ថែម',
      titleEn: 'Make-up day',
      type: 'MAKEUP_DAY',
      startDate: '2026-01-04',
      endDate: '2026-01-04',
      gradeNumbers: [],
      classIds: [],
      attendanceExpected: true,
      notes: '',
    });
    expect(isExpectedSchoolDay('2026-01-04', db.school(), [makeup])).toBe(true);
  });
  it('requires class scope for staff reports and blocks full-school exports', async () => {
    const { db, yearId } = await createTestWorkspace();
    const kg = await createClass(db, yearId, { gradeNumber: -3 });
    const other = await createClass(db, yearId);
    const student = await createStudent(db);
    const student2 = await createStudent(db, { khmerName: 'Other', dateOfBirth: '2012-01-01' });
    await enroll(db, student.id, yearId, -3, kg.id);
    await enroll(db, student2.id, yearId, 5, other.id);
    db.actor = { ...db.actor!, role: 'STAFF', permissions: [] };
    const options = {
      reportId: 'studentsByGrade' as const,
      language: 'en' as const,
      t: translate,
      filters: { academicYearId: yearId },
    };
    expect(() => buildReport(db, options)).toThrow('Select a class');
    expect(() => exportFullSchool(db)).toThrow('SCHOOL_WIDE_EXPORT');
    const report = buildReport(db, {
      ...options,
      filters: { ...options.filters, classId: kg.id, gradeNumber: -3 },
    });
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]).toMatchObject({ grade: 'KD1', students: 1, classes: 1 });
  });
});
