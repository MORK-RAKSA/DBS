import { describe, expect, it } from 'vitest';
import { summarizeRegister } from '@/modules/dashboard/dashboard-data';
import {
  attendance,
  calendarEvent,
  schoolClass,
  schoolProfile,
  studentEnrollment,
  type Attendance,
} from '@/types/domain';

const ids = new Map<string, string>();
const id = (name: string) => {
  if (!ids.has(name)) ids.set(name, crypto.randomUUID());
  return ids.get(name)!;
};
const meta = {
  id: id('record'),
  schemaVersion: 1,
  revision: 1,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  createdBy: 'admin',
  updatedBy: 'admin',
  deleted: false,
  deletedAt: null,
  lastDeviceId: 'test',
};
const cls = schoolClass.parse({
  ...meta,
  id: id('class-a'),
  gradeNumber: 5,
  label: 'A',
  academicYearId: id('year'),
});
const school = schoolProfile.parse({
  ...meta,
  nameKm: 'School',
  nameEn: 'School',
  address: {},
  schoolDays: [1, 2, 3, 4, 5],
});
const roster = [id('s1'), id('s2')].map((studentId) =>
  studentEnrollment.parse({
    ...meta,
    id: studentId,
    studentId,
    classId: cls.id,
    academicYearId: id('year'),
    gradeNumber: 5,
    enrolledAt: '2026-10-01',
  }),
);
const entry = (patch: Partial<Attendance> = {}) =>
  attendance.parse({
    ...meta,
    id: id('entry'),
    academicYearId: id('year'),
    classId: cls.id,
    studentId: id('s1'),
    date: '2026-10-29',
    sessionId: 'morning',
    status: 'PRESENT',
    ...patch,
  });
const input = {
  date: '2026-10-29',
  yearId: id('year'),
  sessionId: 'morning',
  classes: [cls],
  enrollments: roster,
  attendance: [],
  school,
  events: [],
};

describe('dashboard attendance summaries', () => {
  it('keeps missing entries separate from absences and incomplete registers', () => {
    const result = summarizeRegister({ ...input, attendance: [entry()] });
    expect(result).toMatchObject({
      enrolled: 2,
      expected: 2,
      recorded: 1,
      missing: 1,
      absent: 0,
      rate: 100,
    });
    expect(result.classes[0]).toMatchObject({ complete: false, done: 1, total: 2 });
  });

  it('counts one latest class-register status per student and ignores lesson/session/year mismatches', () => {
    const result = summarizeRegister({
      ...input,
      attendance: [
        entry(),
        entry({ id: id('correction'), status: 'ABSENT', revision: 2 }),
        entry({ id: id('lesson'), periodId: id('period'), status: 'PRESENT' }),
        entry({ id: id('pm'), sessionId: 'afternoon' }),
        entry({ id: id('old'), academicYearId: id('old-year') }),
        entry({ id: id('other'), classId: id('other-class') }),
        entry({ id: id('deleted'), studentId: id('s2'), deleted: true }),
      ],
    });
    expect(result).toMatchObject({ recorded: 1, present: 0, absent: 1, missing: 1, rate: 0 });
  });

  it('includes late arrivals in the presence rate and requires the whole roster for completion', () => {
    const result = summarizeRegister({
      ...input,
      attendance: [
        entry({ status: 'LATE' }),
        entry({ id: id('second'), studentId: id('s2'), status: 'SICK' }),
      ],
    });
    expect(result).toMatchObject({ late: 1, sick: 1, recorded: 2, missing: 0, rate: 50 });
    expect(result.classes[0]?.complete).toBe(true);
  });

  it('shows null rather than zero percent when no register entries exist', () => {
    expect(summarizeRegister(input)).toMatchObject({ recorded: 0, missing: 2, rate: null });
  });

  it('respects school closures and make-up days', () => {
    const closure = calendarEvent.parse({
      ...meta,
      titleKm: 'Holiday',
      titleEn: 'Holiday',
      type: 'PUBLIC_HOLIDAY',
      startDate: input.date,
      endDate: input.date,
    });
    expect(summarizeRegister({ ...input, events: [closure] })).toMatchObject({
      expected: 0,
      missing: 0,
      rate: null,
    });
    const makeup = { ...closure, id: id('makeup'), type: 'MAKEUP_DAY' as const };
    expect(summarizeRegister({ ...input, events: [closure, makeup] }).expected).toBe(2);
    expect(summarizeRegister({ ...input, date: '2026-10-25' }).expected).toBe(0);
  });

  it('excludes out-of-scope classes and students not enrolled on the selected date', () => {
    const later = { ...roster[1]!, enrolledAt: '2026-11-01' };
    expect(summarizeRegister({ ...input, enrollments: [roster[0]!, later] }).enrolled).toBe(1);
    expect(summarizeRegister({ ...input, classes: [] })).toMatchObject({
      enrolled: 0,
      recorded: 0,
      missing: 0,
    });
    expect(
      summarizeRegister({ ...input, enrollments: [{ ...roster[0]!, endedAt: '2026-10-20' }] })
        .enrolled,
    ).toBe(0);
  });
});
