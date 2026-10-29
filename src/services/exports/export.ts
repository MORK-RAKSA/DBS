import { gradeLabel, classLabel } from '@/lib/school-labels';
import { PermissionError } from '@/services/db/errors';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { t } from '@/i18n';
import type { SchoolDatabase } from '@/services/db/database';

export interface ExportColumn {
  key: string;
  label: string;
  width?: number;
}

export type ExportRow = Record<string, string | number | null | undefined>;

/** Excel cell text limit; longer values are truncated to keep the workbook valid. */
const EXCEL_CELL_LIMIT = 32767;

function safeCell(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return value;
  // Prevent spreadsheet formula injection from user-entered text.
  const trimmed = value.split('\u0000').join('');
  const guarded = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return guarded.slice(0, EXCEL_CELL_LIMIT);
}

function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function sanitizeFileName(name: string): string {
  const normalized = name.normalize('NFC');
  let cleaned = '';
  for (const character of normalized) {
    const code = character.codePointAt(0) ?? 0;
    cleaned += code < 32 || '\\/:*?"<>|'.includes(character) ? '-' : character;
  }
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, 120) || 'report';
}

export function exportCsv(columns: ExportColumn[], rows: ExportRow[], fileName: string): void {
  const data = rows.map((row) => {
    const record: Record<string, string | number> = {};
    for (const column of columns) {
      const cell = safeCell(row[column.key]);
      record[column.label] = cell;
    }
    return record;
  });
  const csv = Papa.unparse(data, { quotes: true });
  // UTF-8 BOM keeps Khmer readable in Excel on Windows.
  download(
    new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }),
    `${sanitizeFileName(fileName)}.csv`,
  );
}

export interface SheetDefinition {
  name: string;
  columns: ExportColumn[];
  rows: ExportRow[];
}

export function exportXlsx(
  sheets: SheetDefinition[],
  fileName: string,
  options: { autoDownload?: boolean } = { autoDownload: true },
): { blob: Blob; uint8Array: Uint8Array; fileName: string } {
  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const header = sheet.columns.map((column) => column.label);
    const body = sheet.rows.map((row) => sheet.columns.map((column) => safeCell(row[column.key])));
    const worksheet = XLSX.utils.aoa_to_sheet([header, ...body]);
    worksheet['!cols'] = sheet.columns.map((column) => ({
      wch: column.width ?? Math.max(12, column.label.length + 4),
    }));
    XLSX.utils.book_append_sheet(workbook, worksheet, sanitizeFileName(sheet.name).slice(0, 31));
  }
  const output = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as Uint8Array;
  const sanitized = `${sanitizeFileName(fileName)}.xlsx`;
  const blob = new Blob([new Uint8Array(output)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  if (options.autoDownload !== false) {
    download(blob, sanitized);
  }
  return { blob, uint8Array: output, fileName: sanitized };
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Opens the system print dialog with a self-contained document.
 * Printing (and "Save as PDF") preserves Unicode Khmer because the browser
 * shapes the text with the installed font stack.
 */
export function exportFullSchool(
  db: SchoolDatabase,
  options: { autoDownload?: boolean } = { autoDownload: true },
): { blob: Blob; uint8Array: Uint8Array; fileName: string } {
  if (db.actor?.role !== 'ADMIN') throw new PermissionError('SCHOOL_WIDE_EXPORT');
  const language = document.documentElement.lang === 'en' ? 'en' : 'km';
  void language;
  const school = db.school();
  const sheets: SheetDefinition[] = [];

  // Academic years
  const years = db.list('academicYears').filter((y) => !y.deleted);
  if (years.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'label', label: t('years.title'), width: 22 },
      { key: 'startDate', label: t('common.startDate'), width: 14 },
      { key: 'endDate', label: t('common.endDate'), width: 14 },
      { key: 'status', label: t('common.status'), width: 12 },
    ];
    const rows = years.map((year) => ({
      label: year.label,
      startDate: year.startDate,
      endDate: year.endDate,
      status: t('common.status') + ' ' + t(`yearEnd.status.${year.status}`),
    }));
    sheets.push({ name: t('years.title'), columns, rows });
  }

  // Students
  const students = db.list('students').filter((s) => !s.deleted);
  if (students.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'studentCode', label: t('students.code'), width: 14 },
      { key: 'khmerName', label: t('students.khmerName'), width: 26 },
      { key: 'englishName', label: t('students.englishName'), width: 26 },
      { key: 'gender', label: t('common.gender'), width: 10 },
      { key: 'dateOfBirth', label: t('students.dateOfBirth'), width: 14 },
      { key: 'placeOfBirth', label: t('students.placeOfBirth'), width: 24 },
      { key: 'nationality', label: t('students.nationality'), width: 16 },
      { key: 'enrollmentDate', label: t('students.enrollmentDate'), width: 14 },
      { key: 'status', label: t('common.status'), width: 12 },
    ];
    const rows = students.map((student) => ({
      studentCode: student.studentCode,
      khmerName: student.khmerName,
      englishName: student.englishName,
      gender: t(`genders.${student.gender}`),
      dateOfBirth: student.dateOfBirth,
      placeOfBirth: student.placeOfBirth,
      nationality: student.nationality,
      enrollmentDate: student.enrollmentDate,
      status: t(`studentStatus.${student.status}`),
    }));
    sheets.push({ name: t('students.title'), columns, rows });
  }

  // Enrollments
  const enrollments = db.list('studentEnrollments').filter((e) => !e.deleted);
  if (enrollments.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'studentId', label: t('students.id'), width: 14 },
      { key: 'academicYearId', label: t('years.id'), width: 14 },
      { key: 'gradeNumber', label: t('grades.grade'), width: 10 },
      { key: 'classId', label: t('classes.id'), width: 14 },
      { key: 'status', label: t('common.status'), width: 12 },
      { key: 'enrolledAt', label: t('common.enrolledAt'), width: 14 },
    ];
    const rows = enrollments.map((item) => ({
      studentId: item.studentId,
      academicYearId: item.academicYearId,
      gradeNumber: gradeLabel(item.gradeNumber),
      classId: item.classId ?? '',
      status: t(`enrollmentStatus.${item.status}`),
      enrolledAt: item.enrolledAt,
    }));
    sheets.push({ name: t('students.enrollments'), columns, rows });
  }

  // Guardians
  const guardians = db.list('guardians').filter((g) => !g.deleted);
  if (guardians.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'khmerName', label: t('guardians.khmerName'), width: 26 },
      { key: 'englishName', label: t('guardians.englishName'), width: 26 },
      { key: 'gender', label: t('common.gender'), width: 10 },
      { key: 'phone', label: t('common.phone'), width: 16 },
      { key: 'alternatePhone', label: t('guardians.alternatePhone'), width: 16 },
      { key: 'occupation', label: t('guardians.occupation'), width: 24 },
      { key: 'status', label: t('common.status'), width: 12 },
    ];
    const rows = guardians.map((g) => ({
      khmerName: g.khmerName,
      englishName: g.englishName,
      gender: g.gender ? t(`genders.${g.gender}`) : '',
      phone: g.phone,
      alternatePhone: g.alternatePhone,
      occupation: g.occupation,
      status: t('common.status'),
    }));
    sheets.push({ name: t('guardians.title'), columns, rows });
  }

  // Student guards
  const links = db.list('studentGuardians').filter((l) => !l.deleted);
  if (links.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'studentId', label: t('students.id'), width: 14 },
      { key: 'guardianId', label: t('guardians.id'), width: 14 },
      { key: 'relationship', label: t('guardians.relationship'), width: 20 },
      { key: 'isPrimary', label: t('guardians.primary'), width: 12 },
      { key: 'isEmergency', label: t('guardians.emergency'), width: 12 },
    ];
    const rows = links.map((l) => ({
      studentId: l.studentId,
      guardianId: l.guardianId,
      relationship: t(`relationships.${l.relationship}`),
      isPrimary: l.isPrimary ? t('common.yes') : t('common.no'),
      isEmergency: l.isEmergency ? t('common.yes') : t('common.no'),
    }));
    sheets.push({ name: t('guardians.studentLinks'), columns, rows });
  }

  // Teachers
  const teachers = db.list('teachers').filter((t) => !t.deleted);
  if (teachers.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'teacherCode', label: t('teachers.code'), width: 14 },
      { key: 'khmerName', label: t('teachers.khmerName'), width: 26 },
      { key: 'englishName', label: t('teachers.englishName'), width: 26 },
      { key: 'gender', label: t('common.gender'), width: 10 },
      { key: 'dateOfBirth', label: t('teachers.dateOfBirth'), width: 14 },
      { key: 'phone', label: t('common.phone'), width: 16 },
      { key: 'email', label: t('common.email'), width: 26 },
      { key: 'status', label: t('common.status'), width: 12 },
    ];
    const rows = teachers.map((teacher) => ({
      teacherCode: teacher.teacherCode,
      khmerName: teacher.khmerName,
      englishName: teacher.englishName,
      gender: t(`genders.${teacher.gender}`),
      dateOfBirth: teacher.dateOfBirth,
      phone: teacher.phone,
      email: teacher.email,
      status: t('common.status'),
    }));
    sheets.push({ name: t('teachers.title'), columns, rows });
  }

  // Staff
  const staff = db.list('staff').filter((s) => !s.deleted);
  if (staff.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'staffCode', label: t('staff.code'), width: 14 },
      { key: 'khmerName', label: t('staff.khmerName'), width: 26 },
      { key: 'englishName', label: t('staff.englishName'), width: 26 },
      { key: 'gender', label: t('common.gender'), width: 10 },
      { key: 'dateOfBirth', label: t('staff.dateOfBirth'), width: 14 },
      { key: 'phone', label: t('common.phone'), width: 16 },
      { key: 'email', label: t('common.email'), width: 26 },
      { key: 'jobTitle', label: t('staff.jobTitle'), width: 24 },
      { key: 'department', label: t('staff.department'), width: 20 },
      { key: 'employmentStatus', label: t('common.status'), width: 14 },
    ];
    const rows = staff.map((member) => ({
      staffCode: member.staffCode,
      khmerName: member.khmerName,
      englishName: member.englishName,
      gender: t(`genders.${member.gender}`),
      dateOfBirth: member.dateOfBirth,
      phone: member.phone,
      email: member.email,
      jobTitle: member.jobTitle,
      department: member.department,
      employmentStatus: t(`employmentStatus.${member.employmentStatus}`),
    }));
    sheets.push({ name: t('staff.title'), columns, rows });
  }

  // Classes
  const classes = db.list('classes').filter((c) => !c.deleted);
  if (classes.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'id', label: t('classes.id'), width: 14 },
      { key: 'gradeNumber', label: t('classes.grade'), width: 10 },
      { key: 'label', label: t('classes.label'), width: 12 },
      { key: 'room', label: t('classes.room'), width: 16 },
      { key: 'capacity', label: t('classes.capacity'), width: 12 },
      { key: 'homeroomTeacherId', label: t('classes.homeroomTeacher'), width: 24 },
      { key: 'status', label: t('common.status'), width: 12 },
    ];
    const rows = classes.map((item) => ({
      id: item.id,
      gradeNumber: gradeLabel(item.gradeNumber),
      label: item.label,
      room: item.room,
      capacity: item.capacity,
      homeroomTeacherId: item.homeroomTeacherId ?? '',
      status: t('classStatus.ACTIVE'),
    }));
    sheets.push({ name: t('classes.title'), columns, rows });
  }

  // Subjects
  const subjects = db.list('subjects').filter((s) => !s.deleted);
  if (subjects.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'code', label: t('subjects.code'), width: 14 },
      { key: 'nameKm', label: t('subjects.nameKm'), width: 26 },
      { key: 'nameEn', label: t('subjects.nameEn'), width: 26 },
      { key: 'gradeNumbers', label: t('subjects.grades'), width: 18 },
      { key: 'active', label: t('common.active'), width: 12 },
    ];
    const rows = subjects.map((subject) => ({
      code: subject.code,
      nameKm: subject.nameKm,
      nameEn: subject.nameEn,
      grades: subject.gradeNumbers.join(', '),
      active: subject.active ? t('common.yes') : t('common.no'),
    }));
    sheets.push({ name: t('subjects.title'), columns, rows });
  }

  // Teacher assignments
  const assignments = db.list('teachingAssignments').filter((a) => !a.deleted);
  if (assignments.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'teacherId', label: t('teachers.id'), width: 14 },
      { key: 'subjectId', label: t('subjects.id'), width: 14 },
      { key: 'classId', label: t('classes.id'), width: 14 },
      { key: 'academicYearId', label: t('years.id'), width: 14 },
      { key: 'startDate', label: t('common.startDate'), width: 14 },
      { key: 'endDate', label: t('common.endDate'), width: 14 },
    ];
    const rows = assignments.map((a) => ({
      teacherId: a.teacherId,
      subjectId: a.subjectId,
      classId: a.classId,
      academicYearId: a.academicYearId,
      startDate: a.startDate,
      endDate: a.endDate ?? '',
    }));
    sheets.push({ name: t('assignments.title'), columns, rows });
  }

  // Attendance
  const attendance = db.list('attendance').filter((a) => !a.deleted);
  if (attendance.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'studentId', label: t('students.id'), width: 14 },
      { key: 'classId', label: t('classes.id'), width: 14 },
      { key: 'academicYearId', label: t('years.id'), width: 14 },
      { key: 'date', label: t('common.date'), width: 14 },
      { key: 'sessionId', label: t('common.session'), width: 16 },
      { key: 'status', label: t('attendance.status'), width: 12 },
      { key: 'reason', label: t('attendance.reason'), width: 30 },
    ];
    const rows = attendance.map((a) => ({
      studentId: a.studentId,
      classId: a.classId,
      academicYearId: a.academicYearId,
      date: a.date,
      sessionId: a.sessionId,
      status: t(`attendance.${a.status}`),
      reason: a.reason,
    }));
    sheets.push({ name: t('attendance.title'), columns, rows });
  }

  // Sick reports
  const sick = db.list('sickReports').filter((s) => !s.deleted);
  if (sick.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'studentId', label: t('students.id'), width: 14 },
      { key: 'startDate', label: t('sick.startDate'), width: 14 },
      { key: 'endDate', label: t('sick.endDate'), width: 14 },
      { key: 'reason', label: t('sick.reason'), width: 40 },
      { key: 'approvalStatus', label: t('sick.approval'), width: 14 },
      { key: 'guardianNotified', label: t('sick.guardianNotified'), width: 12 },
    ];
    const rows = sick.map((s) => ({
      studentId: s.studentId,
      startDate: s.startDate,
      endDate: s.endDate,
      reason: s.reason,
      approvalStatus: t(`sickApproval.${s.approvalStatus}`),
      guardianNotified: s.guardianNotified ? t('common.yes') : t('common.no'),
    }));
    sheets.push({ name: t('sickReports.title'), columns, rows });
  }

  // Leave requests
  const leaves = db.list('leaveRequests').filter((l) => !l.deleted);
  if (leaves.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'studentId', label: t('students.id'), width: 14 },
      { key: 'leaveType', label: t('leave.type'), width: 16 },
      { key: 'startDate', label: t('leave.startDate'), width: 14 },
      { key: 'endDate', label: t('leave.endDate'), width: 14 },
      { key: 'status', label: t('leave.status'), width: 14 },
      { key: 'guardianName', label: t('leave.guardianName'), width: 24 },
    ];
    const rows = leaves.map((l) => ({
      studentId: l.studentId,
      leaveType: t(`leaveType.${l.leaveType}`),
      startDate: l.startDate,
      endDate: l.endDate,
      status: t(`leaveStatus.${l.status}`),
      guardianName: l.guardianName,
    }));
    sheets.push({ name: t('leaveRequests.title'), columns, rows });
  }

  // Users (people)
  const users = db.list('users').filter((u) => !u.deleted);
  if (users.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'id', label: t('common.id'), width: 14 },
      { key: 'email', label: t('common.email'), width: 26 },
      { key: 'displayName', label: t('common.name'), width: 26 },
      { key: 'role', label: t('roles.admin'), width: 14 },
      { key: 'status', label: t('common.status'), width: 12 },
      { key: 'permissions', label: t('common.permissions'), width: 28 },
    ];
    const rows = users.map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      status: t(`userStatus.${u.status}`),
      permissions: u.permissions.join(', '),
    }));
    sheets.push({ name: t('users.title'), columns, rows });
  }

  // Files
  const files = db.list('files').filter((f) => !f.deleted);
  if (files.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'id', label: t('common.id'), width: 14 },
      { key: 'fileName', label: t('files.name'), width: 30 },
      { key: 'mimeType', label: t('files.type'), width: 24 },
      { key: 'size', label: t('files.size'), width: 14 },
      { key: 'ownerType', label: t('files.ownerType'), width: 18 },
      { key: 'ownerId', label: t('files.ownerId'), width: 18 },
      { key: 'status', label: t('common.status'), width: 12 },
    ];
    const rows = files.map((f) => ({
      id: f.id,
      fileName: f.fileName,
      mimeType: f.mimeType,
      size: f.size,
      ownerType: f.ownerType,
      ownerId: f.ownerId,
      status: t(`fileStatus.${f.status}`),
    }));
    sheets.push({ name: t('files.title'), columns, rows });
  }

  return exportXlsx(
    sheets,
    `${sanitizeFileName(school?.nameKm ?? school?.nameEn ?? 'school')}-full-export-${new Date().toISOString().slice(0, 10)}`,
    options,
  );
}

export function exportStudentsXlsx(
  db: SchoolDatabase,
  options: { autoDownload?: boolean } = { autoDownload: true },
): { blob: Blob; uint8Array: Uint8Array; fileName: string } {
  const school = db.school();
  const students = db.list('students').filter((s) => !s.deleted);
  const enrollments = db
    .list('studentEnrollments')
    .filter((e) => !e.deleted && e.status === 'ACTIVE');
  const classes = db.list('classes').filter((c) => !c.deleted);
  const guardians = db.list('guardians').filter((g) => !g.deleted);
  const links = db.list('studentGuardians').filter((l) => !l.deleted);

  const columns: ExportColumn[] = [
    { key: 'studentCode', label: t('students.code'), width: 16 },
    { key: 'khmerName', label: t('students.khmerName'), width: 24 },
    { key: 'englishName', label: t('students.englishName'), width: 24 },
    { key: 'gender', label: t('common.gender'), width: 10 },
    { key: 'dateOfBirth', label: t('students.dateOfBirth'), width: 14 },
    { key: 'grade', label: t('grades.grade'), width: 10 },
    { key: 'class', label: t('classes.title'), width: 14 },
    { key: 'status', label: t('common.status'), width: 12 },
    { key: 'enrollmentDate', label: t('students.enrollmentDate'), width: 14 },
    { key: 'phone', label: t('common.phone'), width: 16 },
    { key: 'primaryGuardian', label: t('guardians.primaryGuardian'), width: 22 },
    { key: 'guardianPhone', label: t('guardians.phone'), width: 16 },
    { key: 'province', label: t('address.province'), width: 18 },
    { key: 'district', label: t('address.district'), width: 18 },
    { key: 'commune', label: t('address.commune'), width: 18 },
    { key: 'village', label: t('address.village'), width: 18 },
  ];

  const rows: ExportRow[] = students.map((student) => {
    const enrollment = enrollments.find((e) => e.studentId === student.id);
    const cls = enrollment?.classId ? classes.find((c) => c.id === enrollment.classId) : null;
    const primaryLink =
      links.find((l) => l.studentId === student.id && l.isPrimary) ??
      links.find((l) => l.studentId === student.id);
    const guardian = primaryLink ? guardians.find((g) => g.id === primaryLink.guardianId) : null;
    const addr = student.address;

    return {
      studentCode: student.studentCode,
      khmerName: student.khmerName,
      englishName: student.englishName,
      gender: t(`genders.${student.gender}`),
      dateOfBirth: student.dateOfBirth,
      grade: enrollment ? gradeLabel(enrollment.gradeNumber) : '',
      class: cls ? classLabel(cls) : '',
      status: t(`studentStatus.${student.status}`),
      enrollmentDate: student.enrollmentDate,
      phone: student.emergencyContacts?.[0]?.phone ?? '',
      primaryGuardian: guardian?.khmerName ?? student.emergencyContacts?.[0]?.name ?? '',
      guardianPhone: guardian?.phone ?? student.emergencyContacts?.[0]?.phone ?? '',
      province: addr?.snapshot?.provinceKm || addr?.snapshot?.provinceEn || '',
      district: addr?.snapshot?.districtKm || addr?.snapshot?.districtEn || '',
      commune: addr?.snapshot?.communeKm || addr?.snapshot?.communeEn || '',
      village: addr?.snapshot?.villageKm || addr?.snapshot?.villageEn || '',
    };
  });

  return exportXlsx(
    [{ name: t('students.title'), columns, rows }],
    `${sanitizeFileName(school?.nameKm ?? school?.nameEn ?? 'school')}-students-${new Date().toISOString().slice(0, 10)}`,
    options,
  );
}

export function exportStaffXlsx(
  db: SchoolDatabase,
  options: { autoDownload?: boolean } = { autoDownload: true },
): { blob: Blob; uint8Array: Uint8Array; fileName: string } {
  const school = db.school();
  const staff = db.list('staff').filter((s) => !s.deleted);
  const teachers = db.list('teachers').filter((t) => !t.deleted);

  const columns: ExportColumn[] = [
    { key: 'code', label: t('teachers.code'), width: 16 },
    { key: 'type', label: t('staff.type'), width: 14 },
    { key: 'khmerName', label: t('teachers.khmerName'), width: 24 },
    { key: 'englishName', label: t('teachers.englishName'), width: 24 },
    { key: 'gender', label: t('common.gender'), width: 10 },
    { key: 'phone', label: t('common.phone'), width: 16 },
    { key: 'email', label: t('common.email'), width: 24 },
    { key: 'position', label: t('staff.position'), width: 20 },
    { key: 'status', label: t('common.status'), width: 12 },
  ];

  const staffRows: ExportRow[] = staff.map((s) => ({
    code: s.staffCode,
    type: t('staff.title'),
    khmerName: s.khmerName,
    englishName: s.englishName,
    gender: s.gender ? t(`genders.${s.gender}`) : '',
    phone: s.phone,
    email: s.email,
    position: s.jobTitle,
    status: t('common.active'),
  }));

  const teacherRows: ExportRow[] = teachers.map((tc) => ({
    code: tc.teacherCode,
    type: t('teachers.title'),
    khmerName: tc.khmerName,
    englishName: tc.englishName,
    gender: t(`genders.${tc.gender}`),
    phone: tc.phone,
    email: tc.email,
    position: t('teachers.title'),
    status: t('common.active'),
  }));

  return exportXlsx(
    [
      { name: t('staff.title'), columns, rows: staffRows },
      { name: t('teachers.title'), columns, rows: teacherRows },
    ],
    `${sanitizeFileName(school?.nameKm ?? school?.nameEn ?? 'school')}-staff-and-teachers-${new Date().toISOString().slice(0, 10)}`,
    options,
  );
}

export async function saveExportToDrive(
  folderKey: string,
  fileName: string,
  mimeType: string,
  bytes: Uint8Array,
): Promise<{ id: string }> {
  const { getDrive } = await import('@/services/runtime');
  const drive = getDrive();
  if (!drive) throw new Error(t('sync.notConfigured') || 'Google Drive is not connected.');
  const uploaded = await drive.uploadBinary({
    folderKey,
    fileName,
    mimeType,
    bytes,
  });
  return { id: uploaded.id };
}

export function printReport(options: {
  title: string;
  subtitle?: string;
  schoolName: string;
  columns: ExportColumn[];
  rows: ExportRow[];
  direction?: 'km' | 'en';
}): void {
  const win = window.open('', '_blank', 'width=1100,height=800');
  if (!win) {
    throw new Error('The print window was blocked. Allow pop-ups for this app and try again.');
  }
  const rowsHtml = options.rows
    .map(
      (row) =>
        `<tr>${options.columns
          .map((column) => `<td>${escapeHtml(row[column.key])}</td>`)
          .join('')}</tr>`,
    )
    .join('');
  win.document.write(`<!doctype html>
<html lang="${options.direction ?? 'km'}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(options.title)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font-family: 'Khmer OS Battambang', 'Noto Sans Khmer', 'Battambang', 'Inter', sans-serif; color: #0f172a; margin: 0; padding: 24px; }
  header { border-bottom: 2px solid #1e3a5f; padding-bottom: 10px; margin-bottom: 14px; }
  h1 { font-size: 18px; margin: 0 0 2px; }
  h2 { font-size: 14px; margin: 0; color: #334155; font-weight: 500; }
  .meta { margin-top: 6px; font-size: 10px; color: #64748b; }
  table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  th { background: #eef2f7; text-align: left; border: 1px solid #cbd5e1; padding: 5px 6px; font-weight: 600; }
  td { border: 1px solid #e2e8f0; padding: 4px 6px; vertical-align: top; }
  tbody tr:nth-child(even) td { background: #f8fafc; }
  footer { margin-top: 12px; font-size: 9px; color: #94a3b8; }
</style>
</head>
<body>
  <header>
    <h1>${escapeHtml(options.schoolName)}</h1>
    <h2>${escapeHtml(options.title)}${options.subtitle ? ` · ${escapeHtml(options.subtitle)}` : ''}</h2>
    <p class="meta">${escapeHtml(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Phnom_Penh' }))} · Asia/Phnom_Penh</p>
  </header>
  <table>
    <thead><tr>${options.columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join('')}</tr></thead>
    <tbody>${rowsHtml || `<tr><td colspan="${options.columns.length}">—</td></tr>`}</tbody>
  </table>
  <footer>${escapeHtml(options.schoolName)} · School Management System</footer>
</body>
</html>`);
  win.document.close();
  win.focus();
  // Give the WebView a moment to lay out Khmer text before printing.
  setTimeout(() => {
    win.print();
  }, 350);
}
