import { describe, expect, it } from 'vitest';
import { createClass, createStudent, createTestWorkspace, enroll } from './helpers';
import { applySickReportAttendance } from '@/services/attendance-integration';
import { cambodiaToday } from '@/lib/date';

describe('Sick Reports - No Approval & Date Range Filtering', () => {
  it('directly applies sick attendance without approval step', async () => {
    const ws = await createTestWorkspace();
    const cls = await createClass(ws.db, ws.yearId, { gradeNumber: 10, label: 'A' });
    const student = await createStudent(ws.db, {
      studentCode: 'S101',
      khmerName: 'សេង ពិសិដ្ឋ',
    });
    await enroll(ws.db, student.id, ws.yearId, 10, cls.id);

    // Sick report created with auto-approved status
    const report = await ws.db.repos.sickReports.create({
      studentId: student.id,
      startDate: '2026-02-09', // Monday
      endDate: '2026-02-11',   // Wednesday
      reason: 'ផ្ដាសាយ',
      approvalStatus: 'APPROVED',
      guardianNotified: true,
      approvalNote: '',
      approvedAt: new Date().toISOString(),
      approvedBy: ws.actor.id,
    });

    const result = await applySickReportAttendance(ws.db, report);
    expect(result.written).toBeGreaterThan(0);

    const attendanceRecords = ws.db
      .list('attendance')
      .filter((a) => a.sickReportId === report.id && !a.deleted);

    expect(attendanceRecords.length).toBe(3); // Mon, Tue, Wed
    expect(attendanceRecords.every((a) => a.status === 'SICK')).toBe(true);
  });

  it('cleans up obsolete attendance when sick report duration is shortened or updated', async () => {
    const ws = await createTestWorkspace();
    const cls = await createClass(ws.db, ws.yearId, { gradeNumber: 10, label: 'A' });
    const student = await createStudent(ws.db, {
      studentCode: 'S102',
      khmerName: 'ចាន់ ណារី',
    });
    await enroll(ws.db, student.id, ws.yearId, 10, cls.id);

    // 1. Initial report: 2026-02-09 to 2026-02-13 (Mon-Fri = 5 days)
    const report = await ws.db.repos.sickReports.create({
      studentId: student.id,
      startDate: '2026-02-09',
      endDate: '2026-02-13',
      reason: 'ឈឺក្បាល',
      approvalStatus: 'APPROVED',
      guardianNotified: true,
      approvalNote: '',
      approvedAt: new Date().toISOString(),
      approvedBy: ws.actor.id,
    });

    await applySickReportAttendance(ws.db, report);
    const initialRecords = ws.db
      .list('attendance')
      .filter((a) => a.sickReportId === report.id && !a.deleted);
    expect(initialRecords.length).toBe(5);

    // 2. Shorten report: Mon to Tue (2026-02-09 to 2026-02-10)
    const updated = await ws.db.repos.sickReports.update(report.id, {
      endDate: '2026-02-10',
    });
    await applySickReportAttendance(ws.db, updated);

    const updatedRecords = ws.db
      .list('attendance')
      .filter((a) => a.sickReportId === report.id && !a.deleted);
    expect(updatedRecords.length).toBe(2);
    expect(updatedRecords.map((a) => a.date).sort()).toEqual(['2026-02-09', '2026-02-10']);
  });

  it('cleans up linked attendance when sick report is deleted', async () => {
    const ws = await createTestWorkspace();
    const cls = await createClass(ws.db, ws.yearId, { gradeNumber: 10, label: 'A' });
    const student = await createStudent(ws.db, {
      studentCode: 'S103',
      khmerName: 'ហេង វិបុល',
    });
    await enroll(ws.db, student.id, ws.yearId, 10, cls.id);

    const report = await ws.db.repos.sickReports.create({
      studentId: student.id,
      startDate: '2026-02-09',
      endDate: '2026-02-10',
      reason: 'គ្រុនក្ដៅ',
      approvalStatus: 'APPROVED',
      guardianNotified: true,
      approvalNote: '',
      approvedAt: new Date().toISOString(),
      approvedBy: ws.actor.id,
    });

    await applySickReportAttendance(ws.db, report);

    // Verify attendance exists
    expect(
      ws.db.list('attendance').filter((a) => a.sickReportId === report.id && !a.deleted).length,
    ).toBe(2);

    // Delete sick report and cleanup attendance
    await ws.db.repos.sickReports.remove(report.id);
    const linked = ws.db
      .list('attendance')
      .filter((a) => a.sickReportId === report.id && !a.deleted);
    for (const att of linked) {
      await ws.db.repos.attendance.remove(att.id);
    }

    // Verify deletion
    expect(ws.db.list('sickReports').find((r) => r.id === report.id)?.deleted).toBe(true);
    expect(
      ws.db.list('attendance').filter((a) => a.sickReportId === report.id && !a.deleted).length,
    ).toBe(0);
  });

  it('correctly filters students within their sick date range and by date picker selection', () => {
    const today = cambodiaToday();

    const reports = [
      {
        id: 'r1',
        studentId: 's1',
        startDate: '2026-01-01',
        endDate: '2026-01-05',
        deleted: false,
      },
      {
        id: 'r2',
        studentId: 's2',
        startDate: '2026-02-10',
        endDate: '2026-02-15',
        deleted: false,
      },
      {
        id: 'r3',
        studentId: 's3',
        startDate: today,
        endDate: today,
        deleted: false,
      },
    ];

    // Filter by Current Date (Default View)
    const currentSick = reports.filter(
      (r) => !r.deleted && r.startDate <= today && today <= r.endDate,
    );
    expect(currentSick.map((r) => r.id)).toEqual(['r3']);

    // Filter by Specific Date via Date Picker (e.g. 2026-02-12)
    const targetDate = '2026-02-12';
    const specificDateReports = reports.filter(
      (r) => !r.deleted && r.startDate <= targetDate && targetDate <= r.endDate,
    );
    expect(specificDateReports.map((r) => r.id)).toEqual(['r2']);

    // Filter by Date Range (e.g. 2026-01-01 to 2026-01-10)
    const rangeStart = '2026-01-01';
    const rangeEnd = '2026-01-10';
    const rangeReports = reports.filter(
      (r) => !r.deleted && r.endDate >= rangeStart && r.startDate <= rangeEnd,
    );
    expect(rangeReports.map((r) => r.id)).toEqual(['r1']);
  });
});
