import { describe, expect, it } from 'vitest';
import { createClass, createTestWorkspace } from './helpers';
import { scheduleSpan, entryCoversPeriod } from '@/lib/schedule-span';
import { emptyAddress } from '@/data/cambodia';
import { uuid } from '@/lib/id';

describe('long teaching blocks', () => {
  it('reserves consecutive hours and rejects conflicts inside the later hours', async () => {
    const { db, yearId } = await createTestWorkspace();
    const periods = [0, 1, 2].map((index) => ({
      id: uuid(),
      labelKm: `ម៉ោង ${index + 1}`,
      labelEn: `Period ${index + 1}`,
      startTime: `0${7 + index}:00`,
      endTime: `${String(8 + index).padStart(2, '0')}:00`,
      isBreak: false,
    }));
    await db.repos.school.update(db.school()!.id, { periods });
    const cls = await createClass(db, yearId);
    const other = await createClass(db, yearId, { label: 'B' });
    const teacher = await db.repos.teachers.create({
      teacherCode: 'T-1',
      khmerName: 'Teacher',
      gender: 'MALE',
      joiningDate: '2026-01-01',
      address: emptyAddress(),
    });
    const entry = await db.repos.scheduleEntries.create({
      classId: cls.id,
      academicYearId: yearId,
      dayOfWeek: 1,
      periodId: periods[0]!.id,
      endPeriodId: periods[1]!.id,
      teacherId: teacher.id,
    });
    expect(scheduleSpan(entry, periods)).toMatchObject({ startTime: '07:00', endTime: '09:00' });
    expect(entryCoversPeriod(entry, periods[1]!.id, periods)).toBe(true);
    await expect(
      db.repos.scheduleEntries.create({
        classId: other.id,
        academicYearId: yearId,
        dayOfWeek: 1,
        periodId: periods[1]!.id,
        teacherId: teacher.id,
      }),
    ).rejects.toThrow('already used');
    await expect(
      db.repos.scheduleEntries.create({
        classId: cls.id,
        academicYearId: yearId,
        dayOfWeek: 1,
        periodId: periods[2]!.id,
        teacherId: teacher.id,
      }),
    ).resolves.toBeDefined();
    await db.repos.scheduleEntries.update(entry.id, { endPeriodId: periods[0]!.id });
    await expect(
      db.repos.scheduleEntries.create({
        classId: other.id,
        academicYearId: yearId,
        dayOfWeek: 1,
        periodId: periods[1]!.id,
        teacherId: teacher.id,
      }),
    ).resolves.toBeDefined();
  });
  it('supports three hours and stops a block at a break or time gap', () => {
    const periods = [0, 1, 2].map((index) => ({
      id: uuid(),
      labelKm: 'ម៉ោង',
      labelEn: 'Period',
      startTime: `0${7 + index}:00`,
      endTime: `${String(8 + index).padStart(2, '0')}:00`,
      isBreak: false,
    }));
    const block = { periodId: periods[0]!.id, endPeriodId: periods[2]!.id };
    expect(scheduleSpan(block, periods)?.periodIds).toHaveLength(3);
    expect(
      scheduleSpan(
        block,
        periods.map((period, index) => ({ ...period, isBreak: index === 1 })),
      ),
    ).toBeNull();
    expect(
      scheduleSpan(
        block,
        periods.map((period, index) => (index === 1 ? { ...period, startTime: '08:15' } : period)),
      ),
    ).toBeNull();
    expect(
      scheduleSpan({ periodId: periods[2]!.id, endPeriodId: periods[0]!.id }, periods),
    ).toBeNull();
  });
});
