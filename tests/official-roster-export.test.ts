import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setAppLanguage, t } from '@/i18n';
import { buildReport } from '@/services/reports/report-builder';
import Papa from 'papaparse';
import XLSX from 'xlsx-js-style';
import {
  formatDonBoscoClassBanner,
  formatDonBoscoSchoolHeader,
  splitKhmerName,
  splitEnglishName,
  parseKhmerDob,
  formatKhmerGender,
  buildOfficialRosterCsv,
  createOfficialWorksheet,
  exportOfficialRosterXlsx,
  exportOfficialRosterCsv,
  exportFullSchool,
  exportCsv,
  exportXlsx,
  prepareOfficialStudentRosters,
  prepareOfficialSickRosters,
  type OfficialClassRoster,
} from '@/services/exports/export';
import { createTestWorkspace, createStudent, createClass, enroll, type TestWorkspace } from './helpers';

async function downloadCsv(runExport: () => void): Promise<string> {
  const objectUrl = vi.spyOn(URL, 'createObjectURL');
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  try {
    runExport();
    const blob = objectUrl.mock.calls.at(-1)?.[0];
    if (!(blob instanceof Blob)) throw new Error('Expected a CSV download');
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
  } finally {
    objectUrl.mockRestore();
    click.mockRestore();
  }
}

describe('Official Don Bosco Khmer Roster & Sick Report Exporter', () => {
  let ws: TestWorkspace;

  beforeEach(async () => {
    ws = await createTestWorkspace();
  });

  afterEach(async () => {
    await setAppLanguage('km');
  });

  it('formats school headers and class banners correctly according to Don Bosco template', () => {
    // High school
    expect(formatDonBoscoSchoolHeader('ដុនបូស្កូទឹកថ្លា', 12)).toBe('វិទ្យាល័យដុនបូស្កូទឹកថ្លា');
    expect(formatDonBoscoSchoolHeader('ដុនបូស្កូទឹកថ្លា', 10)).toBe('វិទ្យាល័យដុនបូស្កូទឹកថ្លា');
    // Secondary school
    expect(formatDonBoscoSchoolHeader('ដុនបូស្កូទឹកថ្លា', 9)).toBe('អនុវិទ្យាល័យដុនបូស្កូទឹកថ្លា');
    // Primary school
    expect(formatDonBoscoSchoolHeader('ដុនបូស្កូទឹកថ្លា', 6)).toBe('សាលាបឋមសិក្សាដុនបូស្កូទឹកថ្លា');
    // Kindergarten
    expect(formatDonBoscoSchoolHeader('ដុនបូស្កូទឹកថ្លា', 0)).toBe('សាលាមត្តេយ្យដុនបូស្កូទឹកថ្លា');

    // Banner for 12B
    const banner12B = formatDonBoscoClassBanner({
      gradeNumber: 12,
      sectionLabel: 'B',
      academicYearLabel: '2026-2027',
    });
    expect(banner12B).toBe('   បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  « ខ »   ឆ្នាំសិក្សា ២០២៦ - ២០២៧');

    // Banner for 12A
    const banner12A = formatDonBoscoClassBanner({
      gradeNumber: 12,
      sectionLabel: 'A',
      academicYearLabel: '2026-2027',
    });
    expect(banner12A).toBe('   បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  « ក »   ឆ្នាំសិក្សា ២០២៦ - ២០២៧');

    // Banner for KG3B (legacy grade 0)
    const bannerKG3B = formatDonBoscoClassBanner({
      gradeNumber: 0,
      sectionLabel: '3B',
      academicYearLabel: '2026-2027',
    });
    expect(bannerKG3B).toBe('   បញ្ជីរាយនាមសិស្ស មត្តេយ្យកម្រិតខ្ពស់ ៣  « ខ »   ឆ្នាំសិក្សា ២០២៦ - ២០២៧');

    // Banners for Kindergarten 1 (-3), 2 (-2), and 3 (-1)
    const bannerKG1A = formatDonBoscoClassBanner({
      gradeNumber: -3,
      sectionLabel: 'A',
      academicYearLabel: '2026-2027',
    });
    expect(bannerKG1A).toBe('   បញ្ជីរាយនាមសិស្ស មត្តេយ្យកម្រិតទាប ១  « ក »   ឆ្នាំសិក្សា ២០២៦ - ២០២៧');

    const bannerKG2B = formatDonBoscoClassBanner({
      gradeNumber: -2,
      sectionLabel: 'B',
      academicYearLabel: '2026-2027',
    });
    expect(bannerKG2B).toBe('   បញ្ជីរាយនាមសិស្ស មត្តេយ្យកម្រិតមធ្យម ២  « ខ »   ឆ្នាំសិក្សា ២០២៦ - ២០២៧');

    const bannerKG3A = formatDonBoscoClassBanner({
      gradeNumber: -1,
      sectionLabel: 'A',
      academicYearLabel: '2026-2027',
    });
    expect(bannerKG3A).toBe('   បញ្ជីរាយនាមសិស្ស មត្តេយ្យកម្រិតខ្ពស់ ៣  « ក »   ឆ្នាំសិក្សា ២០២៦ - ២០២៧');
  });

  it('splits names, parses Khmer DOB and formats gender correctly', () => {
    // Khmer name split
    const khmerName = splitKhmerName('គង់ សុគន្ធបញ្ញា');
    expect(khmerName.lastName).toBe('គង់');
    expect(khmerName.firstName).toBe('សុគន្ធបញ្ញា');

    // English name split
    const enName = splitEnglishName('KONG SOKUNPANHA');
    expect(enName.lastName).toBe('KONG');
    expect(enName.firstName).toBe('SOKUNPANHA');

    // DOB
    const dob = parseKhmerDob('2009-04-10');
    expect(dob.day).toBe(10);
    expect(dob.month).toBe('មេសា');
    expect(dob.year).toBe(2009);

    // Gender
    expect(formatKhmerGender('FEMALE')).toBe('ស');
    expect(formatKhmerGender('MALE')).toBe('ប');
  });

  it('generates official roster CSV matching user template layout', () => {
    const mockRoster: OfficialClassRoster = {
      sheetName: '12A',
      schoolName: 'វិទ្យាល័យដុនបូស្កូទឹកថ្លា',
      classBanner: '   បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ក  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧',
      rows: [
        {
          no: 1,
          id: '0905',
          khmerLastName: 'គង់',
          khmerFirstName: 'សុគន្ធបញ្ញា',
          latinLastName: 'KONG',
          latinFirstName: 'SOKUNPANHA',
          gender: 'ស',
          dobDay: 10,
          dobMonth: 'មេសា',
          dobYear: 2009,
          remarks: '',
        },
      ],
      dateString: '2026-09-26',
    };

    const csv = buildOfficialRosterCsv([mockRoster]);
    const lines = csv.split('\n');

    expect(lines[0]).toBe('វិទ្យាល័យដុនបូស្កូទឹកថ្លា,,,,,,,,,,');
    expect(lines[1]).toBe('   បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ក  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧,,,,,,,,,,');
    expect(lines[2]).toBe('ល.រ.,អត្តលេខ,គោត្តនាម និងនាម,,,,ភេទ,ថ្ងៃខែឆ្នាំកំណើត,,,ផ្សេងៗ');
    expect(lines[3]).toBe(',,ខ្មែរ,,ឡាតាំង,,,,,,');
    expect(lines[4]).toBe('1,0905,គង់,សុគន្ធបញ្ញា,KONG,SOKUNPANHA,ស,10,មេសា,2009,');
    expect(lines[5]).toBe(',,,,,,,,,,2026-09-26');
  });

  it('verifies full Khmer Unicode text fidelity in CSV output', () => {
    const mockRoster12A: OfficialClassRoster = {
      sheetName: '12A',
      schoolName: 'វិទ្យាល័យដុនបូស្កូទឹកថ្លា',
      classBanner: '   បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ក  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧',
      rows: [
        {
          no: 1,
          id: '0905',
          khmerLastName: 'គង់',
          khmerFirstName: 'សុគន្ធបញ្ញា',
          latinLastName: 'KONG',
          latinFirstName: 'SOKUNPANHA',
          gender: 'ស',
          dobDay: 10,
          dobMonth: 'មេសា',
          dobYear: 2009,
          remarks: 'ឈឺ: ផ្ដាសាយធំ (បានអនុម័ត)',
        },
        {
          no: 2,
          id: '2459',
          khmerLastName: 'កន',
          khmerFirstName: 'រ៉ានីន',
          latinLastName: 'KON',
          latinFirstName: 'RANIN',
          gender: 'ប',
          dobDay: 3,
          dobMonth: 'មីនា',
          dobYear: 2020,
          remarks: '',
        },
      ],
      dateString: '2026-11-01',
    };

    const mockRoster12B: OfficialClassRoster = {
      sheetName: '12B',
      schoolName: 'វិទ្យាល័យដុនបូស្កូទឹកថ្លា',
      classBanner: '   បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ខ  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧',
      rows: [
        {
          no: 1,
          id: '0906',
          khmerLastName: 'សុខ',
          khmerFirstName: 'សំបូរ',
          latinLastName: 'SOK',
          latinFirstName: 'SAMBOR',
          gender: 'ប',
          dobDay: 15,
          dobMonth: 'ឧសភា',
          dobYear: 2008,
          remarks: '',
        },
      ],
      dateString: '2026-11-01',
    };

    const csv = buildOfficialRosterCsv([mockRoster12A, mockRoster12B]);
    expect(csv).toContain('វិទ្យាល័យដុនបូស្កូទឹកថ្លា');
    expect(csv).toContain('បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ក  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧');
    expect(csv).toContain('បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ខ  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧');
    expect(csv).toContain('ល.រ.,អត្តលេខ,គោត្តនាម និងនាម,,,,ភេទ,ថ្ងៃខែឆ្នាំកំណើត,,,ផ្សេងៗ');
    expect(csv).toContain(',,ខ្មែរ,,ឡាតាំង,,,,,,');
    expect(csv).toContain('1,0905,គង់,សុគន្ធបញ្ញា,KONG,SOKUNPANHA,ស,10,មេសា,2009,ឈឺ: ផ្ដាសាយធំ (បានអនុម័ត)');
    expect(csv).toContain('2,2459,កន,រ៉ានីន,KON,RANIN,ប,3,មីនា,2020,');
    expect(csv).toContain(',,,,,,,,,,2026-11-01');

    // Test UTF-8 BOM encoding:
    const bomPrefix = '\uFEFF';
    const csvWithBom = `${bomPrefix}${csv}`;
    const buffer = Buffer.from(csvWithBom, 'utf8');
    // First 3 bytes of UTF-8 BOM must be 0xEF, 0xBB, 0xBF
    expect(buffer[0]).toBe(0xef);
    expect(buffer[1]).toBe(0xbb);
    expect(buffer[2]).toBe(0xbf);

    // Verify Khmer text decodes cleanly without any replacement characters (U+FFFD)
    const decoded = buffer.toString('utf8');
    expect(decoded).not.toContain('\uFFFD');
    expect(decoded).toContain('វិទ្យាល័យដុនបូស្កូទឹកថ្លា');
    expect(decoded).toContain('សុគន្ធបញ្ញា');
  });

  it('creates an XLSX worksheet with matching header merges', () => {
    const mockRoster: OfficialClassRoster = {
      sheetName: '12B',
      schoolName: 'វិទ្យាល័យដុនបូស្កូទឹកថ្លា',
      classBanner: '   បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ខ  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧',
      rows: [],
      dateString: '2026-09-26',
    };

    const wsSheet = createOfficialWorksheet(mockRoster);
    expect(wsSheet['!merges']).toBeDefined();
    expect(wsSheet['!merges']!.length).toBe(10);
    // Merge 0: School header A1:K1
    expect(wsSheet['!merges']![0]).toEqual({ s: { c: 0, r: 0 }, e: { c: 10, r: 0 } });
    // Merge 1: Banner A2:K2
    expect(wsSheet['!merges']![1]).toEqual({ s: { c: 0, r: 1 }, e: { c: 10, r: 1 } });
    // Merge 2: No A3:A4
    expect(wsSheet['!merges']![2]).toEqual({ s: { c: 0, r: 2 }, e: { c: 0, r: 3 } });
  });

  it('prepares official student rosters from real database records', async () => {
    const cls = await createClass(ws.db, ws.yearId, {
      gradeNumber: 12,
      label: 'A',
    });

    const student = await createStudent(ws.db, {
      studentCode: '0905',
      khmerName: 'គង់ សុគន្ធបញ្ញា',
      englishName: 'KONG SOKUNPANHA',
      gender: 'FEMALE',
      dateOfBirth: '2009-04-10',
    });

    await enroll(ws.db, student.id, ws.yearId, 12, cls.id);

    const rosters = prepareOfficialStudentRosters(ws.db, { classId: cls.id });
    expect(rosters.length).toBe(1);
    expect(rosters[0]!.sheetName).toBe('12A');
    expect(rosters[0]!.rows.length).toBe(1);
    expect(rosters[0]!.rows[0]!.id).toBe('0905');
    expect(rosters[0]!.rows[0]!.khmerLastName).toBe('គង់');
    expect(rosters[0]!.rows[0]!.khmerFirstName).toBe('សុគន្ធបញ្ញា');
    expect(rosters[0]!.rows[0]!.gender).toBe('ស');
    expect(rosters[0]!.rows[0]!.dobMonth).toBe('មេសា');
  });

  it.each(['km', 'en'] as const)('exports Khmer sick-report headings in the %s app', async (language) => {
    await setAppLanguage(language);
    const headings = [
      'ល.រ.', 'អត្តលេខ', 'មូលហេតុអវត្តមាន', 'ព័ត៌មានវេជ្ជសាស្ត្រ (ដែនកំណត់)', 'បានជូនដំណឹងដល់អាណាព្យាបាល',
    ];
    const cls = await createClass(ws.db, ws.yearId, {
      gradeNumber: 12,
      label: 'B',
    });

    const student = await createStudent(ws.db, {
      studentCode: '0906',
      khmerName: 'សុខ សំបូរ',
      englishName: 'SOK SAMBOR',
      gender: 'MALE',
      dateOfBirth: '2008-05-15',
    });

    await enroll(ws.db, student.id, ws.yearId, 12, cls.id);

    await ws.db.repos.sickReports.create({
      studentId: student.id,
      startDate: '2026-02-10',
      endDate: '2026-02-12',
      reason: 'ផ្ដាសាយធំ',
      restrictedNotes: 'Follow-up with the nurse',
      approvalStatus: 'APPROVED',
      guardianNotified: true,
      approvalNote: 'Approved by nurse',
      approvedAt: '2026-02-10T08:00:00Z',
      approvedBy: ws.actor.id,
    });

    const rosters = prepareOfficialSickRosters(ws.db, { classId: cls.id, language });
    expect(rosters.length).toBe(1);
    expect(rosters[0]!.isSickReport).toBe(true);
    expect(rosters[0]!.rows.length).toBe(1);
    expect(rosters[0]!.rows[0]!.id).toBe('0906');
    expect(rosters[0]!.rows[0]!.gender).toBe('ប');
    expect(rosters[0]!.rows[0]!.sickDuration).toBe('10 Feb 2026 – 12 Feb 2026');
    const { uint8Array } = exportOfficialRosterXlsx(rosters, 'sick-report', { autoDownload: false });
    const workbook = XLSX.read(uint8Array, { type: 'array' });
    const worksheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    const headerCells = ['A3', 'B3', 'L3', 'M3', 'N3'];
    expect(headerCells.map((cell) => worksheet[cell]?.v)).toEqual(headings);
    expect([worksheet.L5?.v, worksheet.M5?.v, worksheet.N5?.v]).toEqual([
      'ផ្ដាសាយធំ', 'Follow-up with the nurse', '☑',
    ]);
    const csv = await downloadCsv(() => exportOfficialRosterCsv(rosters, 'sick-report'));
    const csvHeadings = csv.split('\n')[2]!.split(',');
    expect([0, 1, 11, 12, 13].map((index) => csvHeadings[index])).toEqual(headings);
    expect(csv).toContain('ផ្ដាសាយធំ,Follow-up with the nurse,☑');
    expect(csv).not.toContain('Approved by nurse');
  });

  it.each(['km', 'en'] as const)('keeps general export headings in Khmer in the %s app', async (language) => {
    await setAppLanguage(language);
    await createStudent(ws.db, { englishName: 'Unchanged student name' });
    const report = buildReport(ws.db, {
      reportId: 'attendanceByDate',
      filters: { academicYearId: ws.yearId },
      language,
      t,
    });
    expect(report.columns[0]?.label).toBe(language === 'km' ? 'ថ្ងៃខែឆ្នាំ' : 'Date');

    const csv = Papa.parse<string[]>(await downloadCsv(() => exportCsv(report.columns, report.rows, 'attendance')));
    const { uint8Array } = exportXlsx([{ name: 'Attendance', ...report }], 'attendance', { autoDownload: false });
    const xlsx = XLSX.read(uint8Array, { type: 'array' });
    expect(xlsx.SheetNames).toEqual(['Attendance']);
    expect(csv.data[0]?.[0]).toBe('ថ្ងៃខែឆ្នាំ');
    expect(xlsx.Sheets.Attendance?.A1?.v).toBe('ថ្ងៃខែឆ្នាំ');

    const fullSchool = XLSX.read(exportFullSchool(ws.db, { autoDownload: false }).uint8Array, { type: 'array' });
    for (const name of fullSchool.SheetNames) {
      const [headings] = XLSX.utils.sheet_to_json<string[]>(fullSchool.Sheets[name]!, { header: 1 });
      expect(headings?.every((heading) => /[\u1780-\u17ff]/.test(heading))).toBe(true);
    }
    const students = fullSchool.Sheets[t('students.title')];
    expect(students?.C2?.v).toBe('Unchanged student name');
  });

  it('filters rosters by school level (Kindergarten, Primary, Secondary, High)', async () => {
    const clsHigh = await createClass(ws.db, ws.yearId, { gradeNumber: 11, label: 'A' });
    const clsPrimary = await createClass(ws.db, ws.yearId, { gradeNumber: 5, label: 'A' });

    const student1 = await createStudent(ws.db, { studentCode: 'H01', khmerName: 'សិស្ស វិទ្យាល័យ' });
    const student2 = await createStudent(ws.db, { studentCode: 'P01', khmerName: 'សិស្ស បឋម' });

    await enroll(ws.db, student1.id, ws.yearId, 11, clsHigh.id);
    await enroll(ws.db, student2.id, ws.yearId, 5, clsPrimary.id);

    // Filter by HIGH
    const highRosters = prepareOfficialStudentRosters(ws.db, { schoolLevel: 'HIGH' });
    expect(highRosters.some((r) => r.sheetName === '11A')).toBe(true);
    expect(highRosters.some((r) => r.sheetName === '5A')).toBe(false);

    // Filter by PRIMARY
    const primaryRosters = prepareOfficialStudentRosters(ws.db, { schoolLevel: 'PRIMARY' });
    expect(primaryRosters.some((r) => r.sheetName === '5A')).toBe(true);
    expect(primaryRosters.some((r) => r.sheetName === '11A')).toBe(false);
  });
});
