import { lazy, Suspense } from 'react';
import { Navigate, type RouteObject } from 'react-router-dom';
import { App } from '@/app/App';
import { AuthCallbackScreen } from '@/app/auth-screens';
import { InviteAcceptScreen } from '@/app/invite-accept-screen';
import { ErrorBoundary } from '@/app/error-boundary';
import { RequirePermission } from '@/app/guards';
import { PageLoading } from '@/app/page-loading';

const DashboardPage = lazy(() => import('@/modules/dashboard/dashboard-page').then((m) => ({ default: m.DashboardPage })));
const StudentsPage = lazy(() => import('@/modules/students/students-page').then((m) => ({ default: m.StudentsPage })));
const StudentFormPage = lazy(() => import('@/modules/students/student-form-page').then((m) => ({ default: m.StudentFormPage })));
const StudentDetailPage = lazy(() => import('@/modules/students/student-detail-page').then((m) => ({ default: m.StudentDetailPage })));
const TeachersPage = lazy(() => import('@/modules/teachers/teachers-page').then((m) => ({ default: m.TeachersPage })));
const TeacherFormPage = lazy(() => import('@/modules/teachers/teachers-page').then((m) => ({ default: m.TeacherFormPage })));
const GradesPage = lazy(() => import('@/modules/grades/grades-page').then((m) => ({ default: m.GradesPage })));
const ClassesPage = lazy(() => import('@/modules/classes/classes-page').then((m) => ({ default: m.ClassesPage })));
const SubjectsPage = lazy(() => import('@/modules/subjects/subjects-page').then((m) => ({ default: m.SubjectsPage })));
const AssignmentsPage = lazy(() => import('@/modules/assignments/assignments-page').then((m) => ({ default: m.AssignmentsPage })));
const SchedulesPage = lazy(() => import('@/modules/schedules/schedules-page').then((m) => ({ default: m.SchedulesPage })));
const AttendancePage = lazy(() => import('@/modules/attendance/attendance-page').then((m) => ({ default: m.AttendancePage })));
const SickReportsPage = lazy(() => import('@/modules/sick-reports/sick-reports-page').then((m) => ({ default: m.SickReportsPage })));
const LeavePage = lazy(() => import('@/modules/leave/leave-page').then((m) => ({ default: m.LeavePage })));
const CalendarPage = lazy(() => import('@/modules/calendars/calendar-page').then((m) => ({ default: m.CalendarPage })));
const AcademicYearsPage = lazy(() => import('@/modules/academic-years/academic-years-page').then((m) => ({ default: m.AcademicYearsPage })));
const YearEndPage = lazy(() => import('@/modules/year-end/year-end-page').then((m) => ({ default: m.YearEndPage })));
const ReportsPage = lazy(() => import('@/modules/reports/reports-page').then((m) => ({ default: m.ReportsPage })));
const SyncPage = lazy(() => import('@/modules/sync/sync-page').then((m) => ({ default: m.SyncPage })));
const AuditPage = lazy(() => import('@/modules/audit/audit-page').then((m) => ({ default: m.AuditPage })));
const SettingsPage = lazy(() => import('@/modules/settings/settings-page').then((m) => ({ default: m.SettingsPage })));
const FilesPage = lazy(() => import('@/modules/files/files-page').then((m) => ({ default: m.FilesPage })));

function Screen({ children }: { children: React.ReactNode }) {
  return <ErrorBoundary><Suspense fallback={<PageLoading />}>{children}</Suspense></ErrorBoundary>;
}

export const routes: RouteObject[] = [
  { path: '/auth/callback', element: <Screen><AuthCallbackScreen /></Screen> },
  { path: '/invite', element: <Screen><InviteAcceptScreen /></Screen> },
  { path: '/', element: <App />, children: [
    { index: true, element: <Screen><DashboardPage /></Screen> },
    { path: 'students', element: <Screen><RequirePermission permission="STUDENT_VIEW"><StudentsPage /></RequirePermission></Screen> },
    { path: 'students/new', element: <Screen><RequirePermission permission="STUDENT_CREATE"><StudentFormPage /></RequirePermission></Screen> },
    { path: 'students/:id', element: <Screen><RequirePermission permission="STUDENT_VIEW"><StudentDetailPage /></RequirePermission></Screen> },
    { path: 'students/:id/edit', element: <Screen><RequirePermission permission="STUDENT_UPDATE"><StudentFormPage /></RequirePermission></Screen> },
    { path: 'guardians/*', element: <Navigate to='/students' replace /> },
    { path: 'teachers', element: <Screen><RequirePermission permission="TEACHER_VIEW"><TeachersPage /></RequirePermission></Screen> },
    { path: 'teachers/new', element: <Screen><RequirePermission permission="TEACHER_CREATE"><TeacherFormPage /></RequirePermission></Screen> },
    { path: 'teachers/:id/edit', element: <Screen><RequirePermission permission="TEACHER_UPDATE"><TeacherFormPage /></RequirePermission></Screen> },
    { path: 'staff', element: <Navigate to='/settings?tab=staff' replace /> },
    { path: 'staff/*', element: <Navigate to='/settings?tab=staff' replace /> },
    { path: 'users', element: <Navigate to='/settings?tab=users' replace /> },
    { path: 'permissions', element: <Navigate to='/settings?tab=permissions' replace /> },
    { path: 'grades', element: <Screen><RequirePermission permission="GRADE_VIEW"><GradesPage /></RequirePermission></Screen> },
    { path: 'classes', element: <Screen><RequirePermission permission="CLASS_VIEW"><ClassesPage /></RequirePermission></Screen> },
    { path: 'subjects', element: <Screen><RequirePermission permission="SUBJECT_VIEW"><SubjectsPage /></RequirePermission></Screen> },
    { path: 'assignments', element: <Screen><RequirePermission permission="ASSIGNMENT_VIEW"><AssignmentsPage /></RequirePermission></Screen> },
    { path: 'schedules', element: <Screen><RequirePermission permission="SCHEDULE_VIEW"><SchedulesPage /></RequirePermission></Screen> },
    { path: 'attendance', element: <Screen><RequirePermission permission="ATTENDANCE_VIEW"><AttendancePage /></RequirePermission></Screen> },
    { path: 'sick-reports', element: <Screen><RequirePermission permission="SICK_REPORT_VIEW"><SickReportsPage /></RequirePermission></Screen> },
    { path: 'leave', element: <Screen><RequirePermission permission="LEAVE_REQUEST_VIEW"><LeavePage /></RequirePermission></Screen> },
    { path: 'calendar', element: <Screen><RequirePermission permission="CALENDAR_VIEW"><CalendarPage /></RequirePermission></Screen> },
    { path: 'academic-years', element: <Screen><RequirePermission permission="ACADEMIC_YEAR_VIEW"><AcademicYearsPage /></RequirePermission></Screen> },
    { path: 'year-end', element: <Screen><RequirePermission permission="ACADEMIC_YEAR_VIEW"><YearEndPage /></RequirePermission></Screen> },
    { path: 'reports', element: <Screen><RequirePermission permission="REPORT_VIEW"><ReportsPage /></RequirePermission></Screen> },
    { path: 'sync', element: <Screen><RequirePermission permission="SYNC_VIEW"><SyncPage /></RequirePermission></Screen> },
    { path: 'audit', element: <Screen><RequirePermission permission="AUDIT_VIEW"><AuditPage /></RequirePermission></Screen> },
    { path: 'settings', element: <Screen><RequirePermission anyOf={['SETTINGS_MANAGE', 'STAFF_VIEW', 'USER_VIEW', 'PERMISSION_MANAGE']}><SettingsPage /></RequirePermission></Screen> },
    { path: 'users', element: <Navigate to='/settings?tab=users' replace /> },
    { path: 'permissions', element: <Navigate to='/settings?tab=permissions' replace /> },
    { path: 'files', element: <Screen><FilesPage /></Screen> },
    { path: 'vacations', element: <Navigate to='/calendar' replace /> },
    { path: '*', element: <Navigate to='/' replace /> },
  ] },
  { path: '*', element: <Navigate to='/' replace /> },
];
