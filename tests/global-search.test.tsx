import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GlobalSearch } from '@/components/layout/global-search';
import { createClass, createStudent, createTestWorkspace, enroll } from './helpers';
import { setRuntimeDbForTesting } from '@/services/runtime';
import '@/i18n';
import i18n from '@/i18n';

afterEach(() => {
  cleanup();
  setRuntimeDbForTesting(null);
});

describe('GlobalSearch grade and class display', () => {
  it('displays the grade and class badge and hint for enrolled students', async () => {
    await i18n.changeLanguage('en');
    const { db, yearId } = await createTestWorkspace();
    setRuntimeDbForTesting(db);

    const cls7A = await createClass(db, yearId, { gradeNumber: 7, label: 'A' });
    const student1 = await createStudent(db, {
      studentCode: 'DBT-2026-0001',
      khmerName: 'ម៉ក់ រក្សា',
      englishName: 'Raksa Mork',
    });
    await enroll(db, student1.id, yearId, 7, cls7A.id);

    render(
      <MemoryRouter>
        <GlobalSearch open={true} onOpenChange={() => {}} />
      </MemoryRouter>,
    );

    const input = screen.getByPlaceholderText(/search/i);
    fireEvent.change(input, { target: { value: 'raksa' } });

    // Should find student1 with label, code, english name, and Grade 7 · 7A
    expect(screen.getByText('ម៉ក់ រក្សា')).toBeInTheDocument();
    expect(screen.getByText(/DBT-2026-0001 · Raksa Mork · Grade 7 · 7A/)).toBeInTheDocument();
    expect(screen.getByText('Grade 7 · 7A')).toBeInTheDocument();
  });

  it('allows searching by class name like "7A"', async () => {
    await i18n.changeLanguage('en');
    const { db, yearId } = await createTestWorkspace();
    setRuntimeDbForTesting(db);

    const cls7A = await createClass(db, yearId, { gradeNumber: 7, label: 'A' });
    const student = await createStudent(db, {
      studentCode: 'DBT-2026-0002',
      khmerName: 'សុខា ស្រីពៅ',
      englishName: 'Sreypov Sokha',
    });
    await enroll(db, student.id, yearId, 7, cls7A.id);

    render(
      <MemoryRouter>
        <GlobalSearch open={true} onOpenChange={() => {}} />
      </MemoryRouter>,
    );

    const input = screen.getByPlaceholderText(/search/i);
    fireEvent.change(input, { target: { value: '7A' } });

    expect(screen.getByText('សុខា ស្រីពៅ')).toBeInTheDocument();
  });

  it('handles students without english name without trailing dots', async () => {
    await i18n.changeLanguage('en');
    const { db, yearId } = await createTestWorkspace();
    setRuntimeDbForTesting(db);

    const cls = await createClass(db, yearId, { gradeNumber: 12, label: 'B' });
    const student = await createStudent(db, {
      studentCode: 'DBT-2026-0003',
      khmerName: 'គង់ វិចិត្រ',
      englishName: '',
    });
    await enroll(db, student.id, yearId, 12, cls.id);

    render(
      <MemoryRouter>
        <GlobalSearch open={true} onOpenChange={() => {}} />
      </MemoryRouter>,
    );

    const input = screen.getByPlaceholderText(/search/i);
    fireEvent.change(input, { target: { value: 'វិចិត្រ' } });

    expect(screen.getByText('គង់ វិចិត្រ')).toBeInTheDocument();
    // Hint should NOT have double dots or trailing dot
    expect(screen.getByText('DBT-2026-0003 · Grade 12 · 12B')).toBeInTheDocument();
  });

  it('displays kindergarten grade and class properly', async () => {
    await i18n.changeLanguage('en');
    const { db, yearId } = await createTestWorkspace();
    setRuntimeDbForTesting(db);

    const clsKG1 = await createClass(db, yearId, { gradeNumber: -3, label: 'A' });
    const student = await createStudent(db, {
      studentCode: 'DBT-2026-0004',
      khmerName: 'លីណា',
      englishName: 'Lina',
    });
    await enroll(db, student.id, yearId, -3, clsKG1.id);

    render(
      <MemoryRouter>
        <GlobalSearch open={true} onOpenChange={() => {}} />
      </MemoryRouter>,
    );

    const input = screen.getByPlaceholderText(/search/i);
    fireEvent.change(input, { target: { value: 'lina' } });

    expect(screen.getByText('លីណា')).toBeInTheDocument();
    expect(screen.getByText('KD1 · KD1 A')).toBeInTheDocument();
  });

  it('searches students by guardian name and phone number', async () => {
    await i18n.changeLanguage('en');
    const { db, yearId } = await createTestWorkspace();
    setRuntimeDbForTesting(db);

    const cls = await createClass(db, yearId, { gradeNumber: 8, label: 'A' });
    const student = await createStudent(db, {
      studentCode: 'DBT-2026-0005',
      khmerName: 'ចាន់ តារា',
      englishName: 'Dara Chan',
      phoneNumber: '011223344',
      telegram: '@darachan',
    });
    await enroll(db, student.id, yearId, 8, cls.id);

    const guardian = await db.repos.guardians.create({
      khmerName: 'ចាន់ វិបុល',
      englishName: 'Vibol Chan',
      phone: '092888999',
      alternatePhone: '088111222',
      occupation: '',
      hasSeparateAddress: false,
      gender: 'MALE',
      address: {
        datasetVersion: 'test',
        provinceCode: '',
        districtCode: '',
        communeCode: '',
        villageCode: '',
        houseNumber: '',
        street: '',
      },
      notes: '',
      photoFileId: null,
    });
    await db.repos.studentGuardians.create({
      studentId: student.id,
      guardianId: guardian.id,
      relationship: 'FATHER',
      isPrimary: true,
      isEmergency: true,
      priority: 1,
      notes: '',
    });

    const { unmount } = render(
      <MemoryRouter>
        <GlobalSearch open={true} onOpenChange={() => {}} />
      </MemoryRouter>,
    );

    const input = screen.getByPlaceholderText(/search/i);

    // Search by guardian phone number
    fireEvent.change(input, { target: { value: '092888999' } });
    expect(screen.getByText('ចាន់ តារា')).toBeInTheDocument();
    expect(screen.getByText(/Guardian: ចាន់ វិបុល/)).toBeInTheDocument();

    // Search by guardian name
    fireEvent.change(input, { target: { value: 'វិបុល' } });
    expect(screen.getByText('ចាន់ តារា')).toBeInTheDocument();

    // Search by student phone number
    fireEvent.change(input, { target: { value: '011223344' } });
    expect(screen.getByText('ចាន់ តារា')).toBeInTheDocument();

    // Search by telegram
    fireEvent.change(input, { target: { value: 'darachan' } });
    expect(screen.getByText('ចាន់ តារា')).toBeInTheDocument();

    unmount();
  });
});
