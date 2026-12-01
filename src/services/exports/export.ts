import { gradeLabel, classLabel } from '@/lib/school-labels';
import { PermissionError } from '@/services/db/errors';
import Papa from 'papaparse';
import XLSX from 'xlsx-js-style';
import { i18n, t } from '@/i18n';
import type { SchoolDatabase } from '@/services/db/database';
import { cambodiaToday, formatDate } from '@/lib/date';
import { SCHOOL_LEVEL_GRADES, type SchoolLevel } from '@/lib/constants';

const khmerHeading = i18n.getFixedT('km');

export interface ExportColumn {
  key: string;
  label: string;
  exportLabel?: string;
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
  const csv = Papa.unparse({
    fields: columns.map((column) => column.exportLabel ?? column.label),
    data: rows.map((row) => columns.map((column) => safeCell(row[column.key]))),
  }, { quotes: true });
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
  const thinBorder = {
    top: { style: 'thin', color: { rgb: 'CBD5E1' } },
    bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
    left: { style: 'thin', color: { rgb: 'CBD5E1' } },
    right: { style: 'thin', color: { rgb: 'CBD5E1' } },
  };

  for (const sheet of sheets) {
    const header = sheet.columns.map((column) => column.exportLabel ?? column.label);
    const body = sheet.rows.map((row) => sheet.columns.map((column) => safeCell(row[column.key])));
    const worksheet = XLSX.utils.aoa_to_sheet([header, ...body]);
    worksheet['!cols'] = sheet.columns.map((column) => ({
      wch: column.width ?? Math.max(12, column.label.length + 4),
    }));

    const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1:A1');
    for (let r = 0; r <= range.e.r; r++) {
      for (let c = 0; c <= range.e.c; c++) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        const cell = worksheet[cellRef];
        if (!cell) continue;
        const isHeader = r === 0;
        cell.s = {
          font: {
            name: 'Khmer OS Battambang',
            sz: isHeader ? 11 : 10,
            bold: isHeader,
          },
          alignment: {
            vertical: 'center',
            horizontal: isHeader ? 'center' : typeof cell.v === 'number' ? 'center' : 'left',
            wrapText: true,
          },
          border: thinBorder,
          ...(isHeader ? { fill: { fgColor: { rgb: 'F1F5F9' } } } : {}),
        };
      }
    }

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
      { key: 'label', label: khmerHeading('years.title'), width: 22 },
      { key: 'startDate', label: khmerHeading('common.startDate'), width: 14 },
      { key: 'endDate', label: khmerHeading('common.endDate'), width: 14 },
      { key: 'status', label: khmerHeading('common.status'), width: 12 },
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
      { key: 'studentCode', label: khmerHeading('students.code'), width: 14 },
      { key: 'khmerName', label: khmerHeading('students.khmerName'), width: 26 },
      { key: 'englishName', label: khmerHeading('students.englishName'), width: 26 },
      { key: 'gender', label: khmerHeading('common.gender'), width: 10 },
      { key: 'dateOfBirth', label: khmerHeading('students.dateOfBirth'), width: 14 },
      { key: 'placeOfBirth', label: khmerHeading('students.placeOfBirth'), width: 24 },
      { key: 'nationality', label: khmerHeading('students.nationality'), width: 16 },
      { key: 'enrollmentDate', label: khmerHeading('students.enrollmentDate'), width: 14 },
      { key: 'status', label: khmerHeading('common.status'), width: 12 },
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
      { key: 'studentId', label: khmerHeading('students.id'), width: 14 },
      { key: 'academicYearId', label: khmerHeading('years.id'), width: 14 },
      { key: 'gradeNumber', label: khmerHeading('grades.grade'), width: 10 },
      { key: 'classId', label: khmerHeading('classes.id'), width: 14 },
      { key: 'status', label: khmerHeading('common.status'), width: 12 },
      { key: 'enrolledAt', label: khmerHeading('common.enrolledAt'), width: 14 },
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
      { key: 'khmerName', label: khmerHeading('guardians.khmerName'), width: 26 },
      { key: 'englishName', label: khmerHeading('guardians.englishName'), width: 26 },
      { key: 'gender', label: khmerHeading('common.gender'), width: 10 },
      { key: 'phone', label: khmerHeading('common.phone'), width: 16 },
      { key: 'alternatePhone', label: khmerHeading('guardians.alternatePhone'), width: 16 },
      { key: 'occupation', label: khmerHeading('guardians.occupation'), width: 24 },
      { key: 'status', label: khmerHeading('common.status'), width: 12 },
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
      { key: 'studentId', label: khmerHeading('students.id'), width: 14 },
      { key: 'guardianId', label: khmerHeading('guardians.id'), width: 14 },
      { key: 'relationship', label: khmerHeading('guardians.relationship'), width: 20 },
      { key: 'isPrimary', label: khmerHeading('guardians.primary'), width: 12 },
      { key: 'isEmergency', label: khmerHeading('guardians.emergency'), width: 12 },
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
      { key: 'teacherCode', label: khmerHeading('teachers.code'), width: 14 },
      { key: 'khmerName', label: khmerHeading('teachers.khmerName'), width: 26 },
      { key: 'englishName', label: khmerHeading('teachers.englishName'), width: 26 },
      { key: 'gender', label: khmerHeading('common.gender'), width: 10 },
      { key: 'dateOfBirth', label: khmerHeading('teachers.dateOfBirth'), width: 14 },
      { key: 'phone', label: khmerHeading('common.phone'), width: 16 },
      { key: 'email', label: khmerHeading('common.email'), width: 26 },
      { key: 'status', label: khmerHeading('common.status'), width: 12 },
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
      { key: 'staffCode', label: khmerHeading('staff.code'), width: 14 },
      { key: 'khmerName', label: khmerHeading('staff.khmerName'), width: 26 },
      { key: 'englishName', label: khmerHeading('staff.englishName'), width: 26 },
      { key: 'gender', label: khmerHeading('common.gender'), width: 10 },
      { key: 'dateOfBirth', label: khmerHeading('staff.dateOfBirth'), width: 14 },
      { key: 'phone', label: khmerHeading('common.phone'), width: 16 },
      { key: 'email', label: khmerHeading('common.email'), width: 26 },
      { key: 'jobTitle', label: khmerHeading('staff.jobTitle'), width: 24 },
      { key: 'department', label: khmerHeading('staff.department'), width: 20 },
      { key: 'employmentStatus', label: khmerHeading('common.status'), width: 14 },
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
      { key: 'id', label: khmerHeading('classes.id'), width: 14 },
      { key: 'gradeNumber', label: khmerHeading('classes.grade'), width: 10 },
      { key: 'label', label: khmerHeading('classes.label'), width: 12 },
      { key: 'room', label: khmerHeading('classes.room'), width: 16 },
      { key: 'capacity', label: khmerHeading('classes.capacity'), width: 12 },
      { key: 'homeroomTeacherId', label: khmerHeading('classes.homeroomTeacher'), width: 24 },
      { key: 'status', label: khmerHeading('common.status'), width: 12 },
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
      { key: 'code', label: khmerHeading('subjects.code'), width: 14 },
      { key: 'nameKm', label: khmerHeading('subjects.nameKm'), width: 26 },
      { key: 'nameEn', label: khmerHeading('subjects.nameEn'), width: 26 },
      { key: 'gradeNumbers', label: khmerHeading('subjects.grades'), width: 18 },
      { key: 'active', label: khmerHeading('common.active'), width: 12 },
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
      { key: 'teacherId', label: khmerHeading('teachers.id'), width: 14 },
      { key: 'subjectId', label: khmerHeading('subjects.id'), width: 14 },
      { key: 'classId', label: khmerHeading('classes.id'), width: 14 },
      { key: 'academicYearId', label: khmerHeading('years.id'), width: 14 },
      { key: 'startDate', label: khmerHeading('common.startDate'), width: 14 },
      { key: 'endDate', label: khmerHeading('common.endDate'), width: 14 },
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
      { key: 'studentId', label: khmerHeading('students.id'), width: 14 },
      { key: 'classId', label: khmerHeading('classes.id'), width: 14 },
      { key: 'academicYearId', label: khmerHeading('years.id'), width: 14 },
      { key: 'date', label: khmerHeading('common.date'), width: 14 },
      { key: 'sessionId', label: khmerHeading('common.session'), width: 16 },
      { key: 'status', label: khmerHeading('attendance.status'), width: 12 },
      { key: 'reason', label: khmerHeading('attendance.reason'), width: 30 },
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
      { key: 'studentId', label: khmerHeading('students.id'), width: 14 },
      { key: 'startDate', label: khmerHeading('sick.startDate'), width: 14 },
      { key: 'endDate', label: khmerHeading('sick.endDate'), width: 14 },
      { key: 'reason', label: khmerHeading('sick.reason'), width: 40 },
      { key: 'medicalDetails', label: khmerHeading('sick.restricted'), width: 40 },
      { key: 'guardianNotified', label: khmerHeading('sick.guardianNotified'), width: 12 },
    ];
    const rows = sick.map((s) => ({
      studentId: s.studentId,
      startDate: s.startDate,
      endDate: s.endDate,
      reason: s.reason,
      medicalDetails: s.restrictedNotes,
      guardianNotified: s.guardianNotified ? '☑' : '☐',
    }));
    sheets.push({ name: t('sickReports.title'), columns, rows });
  }

  // Leave requests
  const leaves = db.list('leaveRequests').filter((l) => !l.deleted);
  if (leaves.length > 0) {
    const columns: ExportColumn[] = [
      { key: 'studentId', label: khmerHeading('students.id'), width: 14 },
      { key: 'leaveType', label: khmerHeading('leave.type'), width: 16 },
      { key: 'startDate', label: khmerHeading('leave.startDate'), width: 14 },
      { key: 'endDate', label: khmerHeading('leave.endDate'), width: 14 },
      { key: 'status', label: khmerHeading('leave.status'), width: 14 },
      { key: 'guardianName', label: khmerHeading('leave.guardianName'), width: 24 },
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
      { key: 'id', label: khmerHeading('common.id'), width: 14 },
      { key: 'email', label: khmerHeading('common.email'), width: 26 },
      { key: 'displayName', label: khmerHeading('common.name'), width: 26 },
      { key: 'role', label: khmerHeading('reports.roleHeading'), width: 14 },
      { key: 'status', label: khmerHeading('common.status'), width: 12 },
      { key: 'permissions', label: khmerHeading('common.permissions'), width: 28 },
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
      { key: 'id', label: khmerHeading('common.id'), width: 14 },
      { key: 'fileName', label: khmerHeading('files.name'), width: 30 },
      { key: 'mimeType', label: khmerHeading('files.type'), width: 24 },
      { key: 'size', label: khmerHeading('files.size'), width: 14 },
      { key: 'ownerType', label: khmerHeading('files.ownerType'), width: 18 },
      { key: 'ownerId', label: khmerHeading('files.ownerId'), width: 18 },
      { key: 'status', label: khmerHeading('common.status'), width: 12 },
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
    { key: 'studentCode', label: khmerHeading('students.code'), width: 16 },
    { key: 'khmerName', label: khmerHeading('students.khmerName'), width: 24 },
    { key: 'englishName', label: khmerHeading('students.englishName'), width: 24 },
    { key: 'gender', label: khmerHeading('common.gender'), width: 10 },
    { key: 'dateOfBirth', label: khmerHeading('students.dateOfBirth'), width: 14 },
    { key: 'grade', label: khmerHeading('grades.grade'), width: 10 },
    { key: 'class', label: khmerHeading('classes.title'), width: 14 },
    { key: 'status', label: khmerHeading('common.status'), width: 12 },
    { key: 'enrollmentDate', label: khmerHeading('students.enrollmentDate'), width: 14 },
    { key: 'phone', label: khmerHeading('common.phone'), width: 16 },
    { key: 'primaryGuardian', label: khmerHeading('guardians.primaryGuardian'), width: 22 },
    { key: 'guardianPhone', label: khmerHeading('guardians.phone'), width: 16 },
    { key: 'province', label: khmerHeading('address.province'), width: 18 },
    { key: 'district', label: khmerHeading('address.district'), width: 18 },
    { key: 'commune', label: khmerHeading('address.commune'), width: 18 },
    { key: 'village', label: khmerHeading('address.village'), width: 18 },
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
    { key: 'code', label: khmerHeading('teachers.code'), width: 16 },
    { key: 'type', label: khmerHeading('staff.type'), width: 14 },
    { key: 'khmerName', label: khmerHeading('teachers.khmerName'), width: 24 },
    { key: 'englishName', label: khmerHeading('teachers.englishName'), width: 24 },
    { key: 'gender', label: khmerHeading('common.gender'), width: 10 },
    { key: 'phone', label: khmerHeading('common.phone'), width: 16 },
    { key: 'email', label: khmerHeading('common.email'), width: 24 },
    { key: 'position', label: khmerHeading('staff.position'), width: 20 },
    { key: 'status', label: khmerHeading('common.status'), width: 12 },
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

/* -------------------------------------------------------------------------- */
/* Official Don Bosco Khmer Roster & Sick Report Exporter                     */
/* -------------------------------------------------------------------------- */

export const KHMER_MONTHS: Record<number, string> = {
  1: 'មករា',
  2: 'កុម្ភៈ',
  3: 'មីនា',
  4: 'មេសា',
  5: 'ឧសភា',
  6: 'មិថុនា',
  7: 'កក្កដា',
  8: 'សីហា',
  9: 'កញ្ញា',
  10: 'តុលា',
  11: 'វិច្ឆិកា',
  12: 'ធ្នូ',
};

const KHMER_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];

export function toKhmerDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => KHMER_DIGITS[Number(d)] ?? d);
}

export function toKhmerSectionLetter(letter: string): string {
  const clean = letter.trim();
  const match = clean.match(/[A-Za-z]/);
  const targetChar = match ? match[0] : clean;
  const map: Record<string, string> = {
    A: 'ក',
    B: 'ខ',
    C: 'គ',
    D: 'ឃ',
    E: 'ង',
    F: 'ច',
    G: 'ឆ',
    H: 'ជ',
    a: 'ក',
    b: 'ខ',
    c: 'គ',
    d: 'ឃ',
    e: 'ង',
    f: 'ច',
    g: 'ឆ',
    h: 'ជ',
  };
  return map[targetChar] ?? clean;
}

export function formatDonBoscoSchoolHeader(schoolNameKm: string, gradeNumber: number): string {
  const defaultBase = 'ដុនបូស្កូទឹកថ្លា';
  const baseName = schoolNameKm?.includes('ដុនបូស្កូ') ? defaultBase : (schoolNameKm || defaultBase);
  if (gradeNumber >= 10) return `វិទ្យាល័យ${baseName}`;
  if (gradeNumber >= 7) return `អនុវិទ្យាល័យ${baseName}`;
  if (gradeNumber >= 1) return `សាលាបឋមសិក្សា${baseName}`;
  return `សាលាមត្តេយ្យ${baseName}`;
}

export function formatDonBoscoClassBanner(options: {
  gradeNumber: number;
  sectionLabel: string;
  academicYearLabel: string;
  titlePrefix?: string;
}): string {
  const { gradeNumber, sectionLabel, academicYearLabel, titlePrefix = '   បញ្ជីរាយនាមសិស្ស' } = options;
  const khmerSection = toKhmerSectionLetter(sectionLabel);
  const khmerYear = toKhmerDigits(academicYearLabel).replace('-', ' - ');

  let classPart = '';
  if (gradeNumber === -3) {
    classPart = `មត្តេយ្យកម្រិតទាប ១  « ${khmerSection} »`;
  } else if (gradeNumber === -2) {
    classPart = `មត្តេយ្យកម្រិតមធ្យម ២  « ${khmerSection} »`;
  } else if (gradeNumber === -1) {
    classPart = `មត្តេយ្យកម្រិតខ្ពស់ ៣  « ${khmerSection} »`;
  } else if (gradeNumber === 0) {
    if (sectionLabel.includes('3') || sectionLabel.toUpperCase().includes('C') || sectionLabel.includes('ខ្ពស់')) {
      classPart = `មត្តេយ្យកម្រិតខ្ពស់ ៣  « ${khmerSection} »`;
    } else if (sectionLabel.includes('2') || sectionLabel.toUpperCase().includes('B') || sectionLabel.includes('មធ្យម')) {
      classPart = `មត្តេយ្យកម្រិតមធ្យម ២  « ${khmerSection} »`;
    } else if (sectionLabel.includes('1') || sectionLabel.toUpperCase().includes('A') || sectionLabel.includes('ទាប')) {
      classPart = `មត្តេយ្យកម្រិតទាប ១  « ${khmerSection} »`;
    } else {
      classPart = `ថ្នាក់មត្តេយ្យ  « ${khmerSection} »`;
    }
  } else {
    const khmerGrade = toKhmerDigits(gradeNumber);
    classPart = `ថ្នាក់ទី ${khmerGrade}  « ${khmerSection} »`;
  }

  return `${titlePrefix} ${classPart}   ឆ្នាំសិក្សា ${khmerYear}`;
}

export function splitKhmerName(fullName: string): { lastName: string; firstName: string } {
  if (!fullName) return { lastName: '', firstName: '' };
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return { lastName: parts[0] ?? '', firstName: '' };
  return {
    lastName: parts[0] ?? '',
    firstName: parts.slice(1).join(' '),
  };
}

export function splitEnglishName(fullName: string): { lastName: string; firstName: string } {
  if (!fullName) return { lastName: '', firstName: '' };
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return { lastName: (parts[0] ?? '').toUpperCase(), firstName: '' };
  return {
    lastName: (parts[0] ?? '').toUpperCase(),
    firstName: parts.slice(1).join(' ').toUpperCase(),
  };
}

export function parseKhmerDob(dobIso: string): { day: number | string; month: string; year: number | string } {
  if (!dobIso) return { day: '', month: '', year: '' };
  const [y, m, d] = dobIso.split('-').map(Number);
  return {
    day: d && Number.isFinite(d) ? d : '',
    month: m && KHMER_MONTHS[m] ? KHMER_MONTHS[m] : '',
    year: y && Number.isFinite(y) ? y : '',
  };
}

export function formatKhmerGender(gender: string): string {
  if (gender === 'FEMALE' || gender === 'F' || gender === 'ស' || gender === 'ស្រី') return 'ស';
  if (gender === 'MALE' || gender === 'M' || gender === 'ប' || gender === 'ប្រុស') return 'ប';
  return '';
}

export interface OfficialRosterRow {
  no: number;
  id: string;
  khmerLastName: string;
  khmerFirstName: string;
  latinLastName: string;
  latinFirstName: string;
  gender: string;
  dobDay: number | string;
  dobMonth: string;
  dobYear: number | string;
  sickDuration?: string;
  absenceReason?: string;
  medicalDetails?: string;
  guardianNotified?: boolean;
  remarks: string;
}

export interface OfficialClassRoster {
  sheetName: string;
  schoolName: string;
  classBanner: string;
  rows: OfficialRosterRow[];
  dateString: string;
  isSickReport?: boolean;
}

export interface OfficialRosterFilters {
  academicYearId?: string;
  schoolLevel?: SchoolLevel | 'ALL' | null;
  gradeNumber?: number | null;
  classId?: string | null;
  startDate?: string;
  endDate?: string;
  language?: 'km' | 'en';
}

export function buildOfficialRosterAoa(roster: OfficialClassRoster): (string | number | null)[][] {
  const aoa: (string | number | null)[][] = [];
  const isSick = Boolean(roster.isSickReport);
  const padLength = isSick ? 13 : 10;

  // Row 1: School Header
  aoa.push([roster.schoolName, ...Array(padLength).fill(null)]);

  // Row 2: Banner
  aoa.push([roster.classBanner, ...Array(padLength).fill(null)]);

  // Row 3: Top header
  const numberHeading = khmerHeading('reports.rosterNumber');
  const idHeading = khmerHeading('reports.rosterId');
  if (isSick) {
    aoa.push([
      numberHeading, idHeading, 'គោត្តនាម និងនាម', null, null, null, 'ភេទ', 'ថ្ងៃខែឆ្នាំកំណើត', null, null,
      khmerHeading('common.date'),
      khmerHeading('sick.reason'),
      khmerHeading('sick.restricted'),
      khmerHeading('sick.guardianNotified'),
    ]);
  } else {
    aoa.push([numberHeading, idHeading, 'គោត្តនាម និងនាម', null, null, null, 'ភេទ', 'ថ្ងៃខែឆ្នាំកំណើត', null, null, 'ផ្សេងៗ']);
  }

  // Row 4: Sub header
  if (isSick) {
    aoa.push([null, null, 'ខ្មែរ', null, 'ឡាតាំង', null, null, null, null, null, null, null, null, null]);
  } else {
    aoa.push([null, null, 'ខ្មែរ', null, 'ឡាតាំង', null, null, null, null, null, null]);
  }

  // Rows 5+: Data rows
  for (const r of roster.rows) {
    if (isSick) {
      aoa.push([
        r.no,
        r.id,
        r.khmerLastName,
        r.khmerFirstName,
        r.latinLastName,
        r.latinFirstName,
        r.gender,
        r.dobDay,
        r.dobMonth,
        r.dobYear,
        r.sickDuration ?? '',
        r.absenceReason ?? '',
        r.medicalDetails ?? '',
        r.guardianNotified ? '☑' : '☐',
      ]);
    } else {
      aoa.push([
        r.no,
        r.id,
        r.khmerLastName,
        r.khmerFirstName,
        r.latinLastName,
        r.latinFirstName,
        r.gender,
        r.dobDay,
        r.dobMonth,
        r.dobYear,
        r.remarks,
      ]);
    }
  }

  // Footer row: pad with nulls then the date string
  const footerRow: (string | number | null)[] = Array(padLength).fill(null);
  footerRow.push(roster.dateString);
  aoa.push(footerRow);

  return aoa;
}

export function createOfficialWorksheet(roster: OfficialClassRoster): XLSX.WorkSheet {
  const aoa = buildOfficialRosterAoa(roster);
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  const isSick = Boolean(roster.isSickReport);
  const totalCols = isSick ? 14 : 11;
  const lastColIdx = totalCols - 1;

  if (isSick) {
    worksheet['!merges'] = [
      { s: { c: 0, r: 0 }, e: { c: lastColIdx, r: 0 } },
      { s: { c: 0, r: 1 }, e: { c: lastColIdx, r: 1 } },
      { s: { c: 0, r: 2 }, e: { c: 0, r: 3 } },
      { s: { c: 1, r: 2 }, e: { c: 1, r: 3 } },
      { s: { c: 2, r: 2 }, e: { c: 5, r: 2 } },
      { s: { c: 2, r: 3 }, e: { c: 3, r: 3 } },
      { s: { c: 4, r: 3 }, e: { c: 5, r: 3 } },
      { s: { c: 6, r: 2 }, e: { c: 6, r: 3 } },
      { s: { c: 7, r: 2 }, e: { c: 9, r: 3 } },
      { s: { c: 10, r: 2 }, e: { c: 10, r: 3 } },
      { s: { c: 11, r: 2 }, e: { c: 11, r: 3 } },
      { s: { c: 12, r: 2 }, e: { c: 12, r: 3 } },
      { s: { c: 13, r: 2 }, e: { c: 13, r: 3 } },
    ];

    worksheet['!cols'] = [
      { wch: 6 },   // No
      { wch: 12 },  // ID
      { wch: 14 },  // គោត្តនាម ខ្មែរ
      { wch: 18 },  // នាម ខ្មែរ
      { wch: 14 },  // គោត្តនាម ឡាតាំង
      { wch: 20 },  // នាម ឡាតាំង
      { wch: 8 },   // ភេទ
      { wch: 6 },   // ថ្ងៃ
      { wch: 12 },  // ខែ
      { wch: 8 },   // ឆ្នាំ
      { wch: 30 },  // Date
      { wch: 38 },  // Reason for absence
      { wch: 44 },  // Medical details
      { wch: 22 },  // Guardian notified
    ];
  } else {
    worksheet['!merges'] = [
      { s: { c: 0, r: 0 }, e: { c: lastColIdx, r: 0 } },
      { s: { c: 0, r: 1 }, e: { c: lastColIdx, r: 1 } },
      { s: { c: 0, r: 2 }, e: { c: 0, r: 3 } },
      { s: { c: 1, r: 2 }, e: { c: 1, r: 3 } },
      { s: { c: 2, r: 2 }, e: { c: 5, r: 2 } },
      { s: { c: 2, r: 3 }, e: { c: 3, r: 3 } },
      { s: { c: 4, r: 3 }, e: { c: 5, r: 3 } },
      { s: { c: 6, r: 2 }, e: { c: 6, r: 3 } },
      { s: { c: 7, r: 2 }, e: { c: 9, r: 3 } },
      { s: { c: 10, r: 2 }, e: { c: 10, r: 3 } },
    ];

    worksheet['!cols'] = [
      { wch: 6 },
      { wch: 12 },
      { wch: 14 },
      { wch: 18 },
      { wch: 14 },
      { wch: 20 },
      { wch: 8 },
      { wch: 6 },
      { wch: 12 },
      { wch: 8 },
      { wch: 26 },
    ];
  }

  const borderThin = {
    top: { style: 'thin', color: { rgb: '94A3B8' } },
    bottom: { style: 'thin', color: { rgb: '94A3B8' } },
    left: { style: 'thin', color: { rgb: '94A3B8' } },
    right: { style: 'thin', color: { rgb: '94A3B8' } },
  };

  const totalRows = aoa.length;
  for (let r = 0; r < totalRows; r++) {
    for (let c = 0; c < totalCols; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      let cell = worksheet[cellRef];
      if (!cell) {
        cell = { t: 's', v: '' };
        worksheet[cellRef] = cell;
      }

      if (r === 0) {
        // School Title
        cell.s = {
          font: { name: 'Khmer OS Battambang', sz: 14, bold: true },
          alignment: { horizontal: 'center', vertical: 'center' },
        };
      } else if (r === 1) {
        // Banner
        cell.s = {
          font: { name: 'Khmer OS Battambang', sz: 12, bold: true },
          alignment: { horizontal: 'center', vertical: 'center' },
        };
      } else if (r === 2 || r === 3) {
        // Table Headers
        cell.s = {
          font: { name: 'Khmer OS Battambang', sz: 11, bold: true },
          alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
          fill: { fgColor: { rgb: 'F1F5F9' } },
          border: borderThin,
        };
      } else if (r === totalRows - 1) {
        // Footer (date)
        cell.s = {
          font: { name: 'Khmer OS Battambang', sz: 10, italic: true },
          alignment: { horizontal: 'right', vertical: 'center' },
        };
      } else {
        // Data Rows
        const isCenterCol = isSick
          ? [0, 1, 6, 7, 8, 9, 10, 13].includes(c)
          : [0, 1, 6, 7, 8, 9].includes(c);
        cell.s = {
          font: { name: 'Khmer OS Battambang', sz: 11 },
          alignment: {
            horizontal: isCenterCol ? 'center' : 'left',
            vertical: 'center',
            wrapText: isSick && (c === 11 || c === 12),
          },
          border: borderThin,
        };
      }
    }
  }

  return worksheet;
}

export function buildOfficialRosterCsv(rosters: OfficialClassRoster[]): string {
  const sections: string[] = [];
  for (const roster of rosters) {
    const aoa = buildOfficialRosterAoa(roster);
    const lines = aoa.map((row) =>
      row
        .map((cell) => {
          if (cell === null || cell === undefined) return '';
          const str = String(safeCell(cell));
          if (str.includes(',') || str.includes('\n') || str.includes('"')) {
            return `"${str.replace(/"/g, '""')}"`;
          }
          return str;
        })
        .join(','),
    );
    sections.push(lines.join('\n'));
  }
  return sections.join('\n,,,,,,,,,,\n');
}

export function exportOfficialRosterXlsx(
  rosters: OfficialClassRoster[],
  fileName: string,
  options: { autoDownload?: boolean } = { autoDownload: true },
): { blob: Blob; uint8Array: Uint8Array; fileName: string } {
  const workbook = XLSX.utils.book_new();
  for (const roster of rosters) {
    const worksheet = createOfficialWorksheet(roster);
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      sanitizeFileName(roster.sheetName).slice(0, 31) || 'Sheet',
    );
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

export function exportOfficialRosterCsv(
  rosters: OfficialClassRoster[],
  fileName: string,
): void {
  const csv = buildOfficialRosterCsv(rosters);
  download(
    new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }),
    `${sanitizeFileName(fileName)}.csv`,
  );
}

export function buildExportFileName(options: {
  reportType: 'roster' | 'sick' | 'students' | 'report';
  academicYearLabel?: string;
  schoolLevel?: string | null;
  gradeNumber?: number | null;
  classLabel?: string | null;
  date?: string;
  language?: 'km' | 'en';
}): string {
  const dateStr = options.date ?? cambodiaToday();
  const isKm = options.language === 'km';

  let prefix = '';
  if (options.reportType === 'roster') {
    prefix = isKm ? 'បញ្ជីរាយនាមសិស្ស' : 'student-roster';
  } else if (options.reportType === 'sick') {
    prefix = isKm ? 'បញ្ជីសិស្សឈឺ' : 'sick-report';
  } else if (options.reportType === 'students') {
    prefix = isKm ? 'ទិន្នន័យសិស្ស' : 'students-database';
  } else {
    prefix = isKm ? 'របាយការណ៍' : 'report';
  }

  let scope = '';
  if (options.classLabel) {
    scope = options.classLabel.replace(/\s+/g, '');
  } else if (options.gradeNumber != null) {
    const gLabel = gradeLabel(options.gradeNumber, options.language).replace(/\s+/g, '');
    scope = `${gLabel}-${isKm ? 'គ្រប់ថ្នាក់' : 'all-classes'}`;
  } else if (options.schoolLevel && options.schoolLevel !== 'ALL') {
    scope = `${options.schoolLevel}-${isKm ? 'គ្រប់កម្រិត' : 'all-grades'}`;
  } else {
    scope = isKm ? 'គ្រប់ថ្នាក់-គ្រប់កម្រិត' : 'all-classes-all-grades';
  }

  return `${prefix}-${scope}-${dateStr}`;
}

/**
 * Prepares official Don Bosco rosters for students enrolled in classes.
 */
export function prepareOfficialStudentRosters(
  db: SchoolDatabase,
  filters?: OfficialRosterFilters,
): OfficialClassRoster[] {
  const school = db.school();
  const yearId = filters?.academicYearId || school?.currentAcademicYearId;
  const academicYears = db.list('academicYears').filter((y) => !y.deleted);
  const activeYear = academicYears.find((y) => y.id === yearId) ?? academicYears[0];
  const yearLabel = activeYear?.label ?? '2026-2027';

  const levelGrades =
    filters?.schoolLevel && filters.schoolLevel !== 'ALL'
      ? SCHOOL_LEVEL_GRADES[filters.schoolLevel]
      : null;

  const allClasses = db.list('classes').filter((c) => !c.deleted);
  const targetClasses = allClasses
    .filter((c) => {
      if (activeYear && c.academicYearId !== activeYear.id) return false;
      if (levelGrades && !levelGrades.includes(c.gradeNumber)) return false;
      if (filters?.classId && c.id !== filters.classId) return false;
      if (filters?.gradeNumber != null && c.gradeNumber !== filters.gradeNumber) return false;
      return true;
    })
    .sort((a, b) => b.gradeNumber - a.gradeNumber || a.label.localeCompare(b.label));

  const allEnrollments = db
    .list('studentEnrollments')
    .filter((e) => !e.deleted && e.status === 'ACTIVE');
  const allStudents = db.list('students').filter((s) => !s.deleted);
  const studentMap = new Map(allStudents.map((s) => [s.id, s]));

  const todayStr = cambodiaToday();
  const rosters: OfficialClassRoster[] = [];

  for (const cls of targetClasses) {
    const classEnrollments = allEnrollments.filter((e) => e.classId === cls.id);
    const enrolledStudents = classEnrollments
      .map((e) => studentMap.get(e.studentId))
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .sort((a, b) => a.khmerName.localeCompare(b.khmerName));

    const rows: OfficialRosterRow[] = enrolledStudents.map((student, idx) => {
      const khmer = splitKhmerName(student.khmerName);
      const latin = splitEnglishName(student.englishName);
      const dob = parseKhmerDob(student.dateOfBirth);
      return {
        no: idx + 1,
        id: student.studentCode,
        khmerLastName: khmer.lastName,
        khmerFirstName: khmer.firstName,
        latinLastName: latin.lastName,
        latinFirstName: latin.firstName,
        gender: formatKhmerGender(student.gender),
        dobDay: dob.day,
        dobMonth: dob.month,
        dobYear: dob.year,
        remarks: student.notes || '',
      };
    });

    const sheetName =
      cls.gradeNumber === -3
        ? `KD1${cls.label}`
        : cls.gradeNumber === -2
          ? `KD2${cls.label}`
          : cls.gradeNumber === -1
            ? `KD3${cls.label}`
            : cls.gradeNumber === 0
              ? `KD${cls.label}`
              : `${cls.gradeNumber}${cls.label}`;
    const schoolName = formatDonBoscoSchoolHeader(school?.nameKm ?? '', cls.gradeNumber);
    const classBanner = formatDonBoscoClassBanner({
      gradeNumber: cls.gradeNumber,
      sectionLabel: cls.label,
      academicYearLabel: yearLabel,
      titlePrefix: '   បញ្ជីរាយនាមសិស្ស',
    });

    rosters.push({
      sheetName,
      schoolName,
      classBanner,
      rows,
      dateString: todayStr,
      isSickReport: false,
    });
  }

  return rosters;
}

/**
 * Prepares official Don Bosco rosters for sick reports.
 */
export function prepareOfficialSickRosters(
  db: SchoolDatabase,
  filters?: OfficialRosterFilters,
): OfficialClassRoster[] {
  const school = db.school();
  const yearId = filters?.academicYearId || school?.currentAcademicYearId;
  const academicYears = db.list('academicYears').filter((y) => !y.deleted);
  const activeYear = academicYears.find((y) => y.id === yearId) ?? academicYears[0];
  const yearLabel = activeYear?.label ?? '2026-2027';

  const levelGrades =
    filters?.schoolLevel && filters.schoolLevel !== 'ALL'
      ? SCHOOL_LEVEL_GRADES[filters.schoolLevel]
      : null;

  const allClasses = db.list('classes').filter((c) => !c.deleted);
  const classMap = new Map(allClasses.map((c) => [c.id, c]));

  const allEnrollments = db
    .list('studentEnrollments')
    .filter((e) => !e.deleted && e.status === 'ACTIVE');
  const allStudents = db.list('students').filter((s) => !s.deleted);
  const studentMap = new Map(allStudents.map((s) => [s.id, s]));

  const sickReports = db.repos.sickReports
    .all()
    .filter((r) => {
      if (r.deleted) return false;
      if (filters?.startDate && r.endDate < filters.startDate) return false;
      if (filters?.endDate && r.startDate > filters.endDate) return false;
      return true;
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  // Group sick reports by class
  const classSickMap = new Map<string, Array<{ student: NonNullable<ReturnType<typeof studentMap.get>>; report: typeof sickReports[0] }>>();

  for (const report of sickReports) {
    const student = studentMap.get(report.studentId);
    if (!student) continue;

    const enrollment = allEnrollments.find(
      (e) => e.studentId === student.id && (activeYear ? e.academicYearId === activeYear.id : true),
    );
    const clsId = enrollment?.classId ?? 'unassigned';

    if (filters?.classId && clsId !== filters.classId) continue;
    const cls = classMap.get(clsId);
    const effectiveGrade = cls ? cls.gradeNumber : (enrollment?.gradeNumber ?? 12);

    if (levelGrades && !levelGrades.includes(effectiveGrade)) continue;
    if (filters?.gradeNumber != null && effectiveGrade !== filters.gradeNumber) continue;

    if (!classSickMap.has(clsId)) {
      classSickMap.set(clsId, []);
    }
    classSickMap.get(clsId)!.push({ student, report });
  }

  // If a specific class was requested but had no sick reports, still return its empty roster
  if (filters?.classId && !classSickMap.has(filters.classId)) {
    classSickMap.set(filters.classId, []);
  }

  const todayStr = cambodiaToday();
  const rosters: OfficialClassRoster[] = [];

  // Sort classes
  const sortedClassIds = [...classSickMap.keys()].sort((a, b) => {
    const ca = classMap.get(a);
    const cb = classMap.get(b);
    if (ca && cb) return cb.gradeNumber - ca.gradeNumber || ca.label.localeCompare(cb.label);
    if (ca) return -1;
    if (cb) return 1;
    return a.localeCompare(b);
  });

  for (const clsId of sortedClassIds) {
    const cls = classMap.get(clsId);
    const gradeNum = cls?.gradeNumber ?? (levelGrades ? levelGrades[levelGrades.length - 1] : 12);
    const label = cls?.label ?? 'A';
    const entries = classSickMap.get(clsId) ?? [];

    const rows: OfficialRosterRow[] = entries.map((entry, idx) => {
      const { student, report } = entry;
      const khmer = splitKhmerName(student.khmerName);
      const latin = splitEnglishName(student.englishName);
      const dob = parseKhmerDob(student.dateOfBirth);

      const startFmt = formatDate(report.startDate, 'en');
      const endFmt = formatDate(report.endDate, 'en');
      const sickDuration = report.startDate === report.endDate ? startFmt : `${startFmt} – ${endFmt}`;

      return {
        no: idx + 1,
        id: student.studentCode,
        khmerLastName: khmer.lastName,
        khmerFirstName: khmer.firstName,
        latinLastName: latin.lastName,
        latinFirstName: latin.firstName,
        gender: formatKhmerGender(student.gender),
        dobDay: dob.day,
        dobMonth: dob.month,
        dobYear: dob.year,
        sickDuration,
        absenceReason: report.reason,
        medicalDetails: report.restrictedNotes,
        guardianNotified: report.guardianNotified,
        remarks: '',
      };
    });

    const sheetName = cls
      ? (cls.gradeNumber === -3
          ? `KD1${cls.label}`
          : cls.gradeNumber === -2
            ? `KD2${cls.label}`
            : cls.gradeNumber === -1
              ? `KD3${cls.label}`
              : cls.gradeNumber === 0
                ? `KD${cls.label}`
                : `${cls.gradeNumber}${cls.label}`)
      : 'Sick';
    const schoolName = formatDonBoscoSchoolHeader(school?.nameKm ?? '', gradeNum);
    const classBanner = formatDonBoscoClassBanner({
      gradeNumber: gradeNum,
      sectionLabel: label,
      academicYearLabel: yearLabel,
      titlePrefix: '   បញ្ជីរាយនាមសិស្ស',
    });

    rosters.push({
      sheetName,
      schoolName,
      classBanner,
      rows,
      dateString: todayStr,
      isSickReport: true,
    });
  }

  // Fallback if no sick reports at all
  if (rosters.length === 0) {
    const defaultGrade = levelGrades ? levelGrades[levelGrades.length - 1] : 12;
    const schoolName = formatDonBoscoSchoolHeader(school?.nameKm ?? '', defaultGrade);
    const classBanner = formatDonBoscoClassBanner({
      gradeNumber: defaultGrade,
      sectionLabel: 'A',
      academicYearLabel: yearLabel,
      titlePrefix: '   បញ្ជីរាយនាមសិស្ស',
    });
    rosters.push({
      sheetName: 'Sick',
      schoolName,
      classBanner,
      rows: [],
      dateString: todayStr,
      isSickReport: true,
    });
  }

  return rosters;
}

