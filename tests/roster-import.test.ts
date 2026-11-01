import { describe, expect, it } from 'vitest';
import XLSX from 'xlsx-js-style';
import { createTestWorkspace } from './helpers';
import {
  detectGradeAndClass,
  parseRosterCsvText,
  parseRosterWorkbook,
  planRosterImport,
  runRosterImport,
} from '@/services/imports/roster-import';

function workbook() {
  const head = (title: string) => [
    ['សាលា'],
    [title],
    ['No', 'ID', 'គោត្តនាម និងនាម', '', '', '', 'ភេទ', 'ថ្ងៃខែឆ្នាំកំណើត', '', '', 'ផ្សេងៗ'],
    ['', '', 'ខ្មែរ', '', 'ឡាតាំង'],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ...head('   បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ខ  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧'),
      [1, '0905', 'គង់', 'សុគន្ធបញ្ញា', 'KONG', 'SOKUNPANHA', 'ស', 10, 'មេសា', 2009, ''],
      [2, '', 'ចាន់', 'ដារ៉ា', 'CHAN', 'DARA', 'ប', '05', 'តុលា', ' 2008', 'note'],
      [3, '', '', '', '', '', '', '', '', '', ''],
      [4, '0907', 'ហេង', 'សុខា', 'HENG', 'SOKHA', 'ស', '31', 'កុម្ភៈ', '2009', ''],
    ]),
    '12B',
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ...head('   បញ្ជីរាយនាមសិស្ស មត្តេយ្យកម្រិតខ្ពស់ ៣  ˝ ក  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧'),
      [1, 2444, 'គា', 'វិរៈ', 'KEA', 'VIRAK', 'ប', 10, 'វិច្ឆិកា', 2020, ''],
    ]),
    'KG3A',
  );
  return wb;
}

describe('official roster import', () => {
  it('detects grade and class from the title or sheet name', () => {
    expect(detectGradeAndClass('បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ខ  “', 'x')).toEqual({
      gradeNumber: 12,
      classLabel: 'B',
    });
    expect(detectGradeAndClass('បញ្ជីរាយនាមសិស្ស មត្តេយ្យកម្រិតទាប ១  ˝ ក  “', 'x')).toEqual({
      gradeNumber: -3,
      classLabel: 'A',
    });
    expect(detectGradeAndClass('', 'KG2C')).toEqual({ gradeNumber: -2, classLabel: 'C' });
    expect(detectGradeAndClass('', '7A')).toEqual({ gradeNumber: 7, classLabel: 'A' });
  });

  it('parses, validates and imports students with their classes', async () => {
    const { db, yearId } = await createTestWorkspace();
    const sheets = parseRosterWorkbook(workbook());
    expect(sheets.map((s) => [s.sheet, s.gradeNumber, s.classLabel])).toEqual([
      ['12B', 12, 'B'],
      ['KG3A', -1, 'A'],
    ]);
    const plan = planRosterImport(sheets, db.list('students'));
    expect(plan.ready).toHaveLength(3);
    expect(plan.rejected).toHaveLength(1);
    expect(plan.rejected[0]!.errors[0]).toMatch(/Invalid date of birth/);
    expect(plan.ready[0]).toMatchObject({
      studentCode: '0905',
      khmerName: 'គង់ សុគន្ធបញ្ញា',
      englishName: 'KONG SOKUNPANHA',
      gender: 'FEMALE',
      dateOfBirth: '2009-04-10',
    });

    const result = await runRosterImport(db, plan, {
      academicYearId: yearId,
      enrollmentDate: '2026-01-05',
      codePrefix: 'TST',
    });
    expect(result.failed).toEqual([]);
    expect(result.created).toBe(3);
    expect(result.classesCreated).toBe(2);
    expect(db.list('students')).toHaveLength(3);
    expect(db.list('studentEnrollments')).toHaveLength(3);
    // generated code for the row without an ID
    expect(db.list('students').some((s) => s.studentCode.startsWith('TST-'))).toBe(true);

    // importing again skips everything as duplicates
    const again = planRosterImport(parseRosterWorkbook(workbook()), db.list('students'));
    expect(again.ready).toHaveLength(0);
  });

  it('parses stacked multi-class CSV text with multiple class banners', () => {
    const csv = [
      'វិទ្យាល័យដុនបូស្កូទឹកថ្លា,,,,,,,,,,',
      '   បញ្ជីរាយនាមសិស្ស ថ្នាក់ទី ១២  ˝ ក  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧,,,,,,,,,,',
      'No,ID,គោត្តនាម និងនាម,,,,ភេទ,ថ្ងៃខែឆ្នាំកំណើត,,,ផ្សេងៗ',
      ',,ខ្មែរ,,ឡាតាំង,,,,,,',
      '1,0905,គង់,សុគន្ធបញ្ញា,KONG,SOKUNPANHA,ស,10,មេសា,2009,',
      'សាលាមត្តេយ្យដុនបូស្កូទឹកថ្លា,,,,,,,,,,',
      '   បញ្ជីរាយនាមសិស្ស មត្តេយ្យកម្រិតខ្ពស់ ៣  ˝ ខ  “   ឆ្នាំសិក្សា ២០២៦ - ២០២៧,,,,,,,,,,',
      'No,ID,គោត្តនាម និងនាម,,,,ភេទ,ថ្ងៃខែឆ្នាំកំណើត,,,ផ្សេងៗ',
      ',,ខ្មែរ,,ឡាតាំង,,,,,,',
      '1,2444,គា,វិរៈ,KEA,VIRAK,ប,10,វិច្ឆិកា,2020,',
    ].join('\n');

    const sheets = parseRosterCsvText(csv, 'Pasted');
    expect(sheets).toHaveLength(2);
    expect(sheets[0]).toMatchObject({ sheet: '12A', gradeNumber: 12, classLabel: 'A' });
    expect(sheets[0]!.rows).toHaveLength(1);
    expect(sheets[1]).toMatchObject({ sheet: 'KD3B', gradeNumber: -1, classLabel: 'B' });
    expect(sheets[1]!.rows).toHaveLength(1);
  });
});
