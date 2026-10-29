import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AttendancePage } from '@/modules/attendance/attendance-page';
import { useAppStore } from '@/stores/app-store';
import type { SchoolDatabase } from '@/services/db/database';
import {
  createAttendance,
  createClass,
  createStudent,
  createTestWorkspace,
  enroll,
} from './helpers';
import i18n from '@/i18n';

let workingDb: SchoolDatabase;
vi.mock('@/services/runtime', () => ({ getDb: () => workingDb, getDbOrNull: () => workingDb }));
afterEach(cleanup);
async function prepare() {
  const context = await createTestWorkspace();
  workingDb = context.db;
  const cls = await createClass(context.db, context.yearId);
  const student = await createStudent(context.db);
  await enroll(context.db, student.id, context.yearId, 5, cls.id);
  await createAttendance(context.db, {
    studentId: student.id,
    classId: cls.id,
    academicYearId: context.yearId,
    date: '2026-01-06',
  });
  await i18n.changeLanguage('en');
  useAppStore
    .getState()
    .patch({ actor: context.actor, selectedYearId: context.yearId, dbVersion: Date.now() });
  return { ...context, cls, student };
}
function show(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AttendancePage />
    </MemoryRouter>,
  );
}

describe('attendance details first', () => {
  it('starts read-only and opens editing only when requested', async () => {
    const { cls } = await prepare();
    show(`/attendance?class=${cls.id}&date=2026-01-06`);
    expect(screen.getByText('Present')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /^Status:/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark / edit attendance' }));
    expect(screen.getByRole('combobox', { name: /^Status:/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('combobox', { name: /^Status:/ })).not.toBeInTheDocument();
  });
  it('requires class filters and keeps history specific to the chosen date', async () => {
    const { cls, student } = await prepare();
    const view = show('/attendance');
    expect(screen.queryByText(student.studentCode)).not.toBeInTheDocument();
    expect(screen.getByText('Choose a date, grade and class')).toBeInTheDocument();
    view.unmount();
    show(`/attendance?class=${cls.id}&date=2026-01-07`);
    await userEvent.click(screen.getByRole('tab', { name: 'Attendance history' }));
    expect(
      screen.getByText('No attendance recorded for this class, date and session.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Present')).not.toBeInTheDocument();
  });
  it('hides marking controls from a user without attendance write permissions', async () => {
    const { actor, cls } = await prepare();
    useAppStore.getState().patch({
      actor: {
        ...actor,
        role: 'STAFF',
        permissions: ['ATTENDANCE_VIEW', 'CLASS_VIEW', 'STUDENT_VIEW', 'ACADEMIC_YEAR_VIEW'],
      },
    });
    show(`/attendance?class=${cls.id}&date=2026-01-06`);
    expect(screen.getByText('Present')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Mark / edit attendance' }),
    ).not.toBeInTheDocument();
  });
});
