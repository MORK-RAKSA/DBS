import { gradeLabel, classLabel } from '@/lib/school-labels';
import { useMemo, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { FormCard } from '@/components/forms/record-form-layout';
import { StepBody, StepFormShell } from '@/components/forms/step-form';
import { DateOfBirthPicker } from '@/components/forms/date-of-birth-picker';
import { Checkbox } from '@/components/ui/primitives';
import { RELATIONSHIP_OPTIONS } from '@/lib/constants';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FormGrid } from '@/components/forms/field';
import { Field } from '@/components/forms/field';
import { AddressFields } from '@/components/forms/address-fields';
import { useAddressDataset } from '@/hooks/use-address-data';
import { emptyAddress, formatAddress } from '@/data/cambodia';
import { useClassesForYear, useSelectedAcademicYear, useSchool } from '@/hooks/use-data';
import { getDb, getDbOrNull } from '@/services/runtime';
import { errorMessage } from '@/lib/utils';
import { splitKhmerName, splitEnglishName } from '@/services/exports/export';
import { SCHOOL_LEVELS, SCHOOL_LEVEL_GRADES, schoolLevelLabelKey } from '@/lib/constants';
import { cambodiaToday } from '@/lib/date';
import {
  cambodiaAddress,
  gender as genderSchema,
  isoDate,
  studentStatus,
  type CambodiaAddress,
  type EntityOf,
  type Student,
} from '@/types/domain';
import { translateValidationMessage } from '@/i18n';
import type { CreateInput } from '@/services/db/repository';

const formSchema = z
  .object({
    studentCode: z.string().max(40).default(''),
    khmerLastName: z.string().trim().max(80).default(''),
    khmerFirstName: z.string().trim().max(80).default(''),
    latinLastName: z.string().trim().max(80).default(''),
    latinFirstName: z.string().trim().max(80).default(''),
    khmerName: z.string().default(''),
    englishName: z.string().default(''),
    gender: genderSchema,
    dateOfBirth: isoDate,
    placeOfBirth: z.string().max(300).default(''),
    birthAddress: cambodiaAddress.optional(),
    nationality: z.string().max(60).default('Khmer'),
    phoneNumber: z.string().max(40).default(''),
    telegram: z.string().max(80).default(''),
    enrollmentDate: isoDate,
    status: studentStatus,
    gradeNumber: z.number().int().min(-3).max(12),
    classId: z.string().default(''),
    notes: z.string().max(2000).default(''),
    address: cambodiaAddress,
    guardianName: z.string().trim().min(1, 'Guardian name is required').max(120),
    guardianPhone: z.string().trim().min(3, 'Phone number is required').max(40),
    guardianRelationship: z.string().default('MOTHER'),
    guardianPrimary: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    const combinedKhmer =
      `${data.khmerLastName} ${data.khmerFirstName}`.trim() || data.khmerName.trim();
    if (!combinedKhmer) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Khmer name is required',
        path: ['khmerLastName'],
      });
    }
  });

export type StudentFormValues = z.input<typeof formSchema>;

function nextStudentCode(prefix: string, count: number): string {
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(count + 1).padStart(4, '0')}`;
}

export function StudentForm({
  student,
  onClose,
  onSaved,
}: {
  student?: EntityOf<'students'> | null;
  onClose: () => void;
  onSaved?: (student: EntityOf<'students'>) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const year = useSelectedAcademicYear();
  const school = useSchool();
  const classes = useClassesForYear(year?.id);
  const { dataset } = useAddressDataset();
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const db = getDbOrNull();
  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [saveAttempted, setSaveAttempted] = useState(false);

  const initialGuardian = useMemo(() => {
    if (!student || !db) {
      return { id: '', linkId: '', name: '', phone: '', relationship: 'MOTHER', primary: true };
    }
    const link = db
      .list('studentGuardians')
      .filter((item) => item.studentId === student.id && !item.deleted)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.priority - b.priority)[0];
    if (link) {
      const g = db.list('guardians').find((item) => item.id === link.guardianId && !item.deleted);
      if (g) {
        return {
          id: g.id,
          linkId: link.id,
          name: g.khmerName || g.englishName || '',
          phone: g.phone || '',
          relationship: (link.relationship || 'MOTHER') as string,
          primary: link.isPrimary ?? true,
        };
      }
    }
    return { id: '', linkId: '', name: '', phone: '', relationship: 'MOTHER', primary: true };
  }, [student, db]);

  const existingEnrollment = useMemo(() => {
    if (!student || !year || !db) return null;
    return (
      db
        .list('studentEnrollments')
        .find(
          (item) =>
            item.studentId === student.id && item.academicYearId === year.id && !item.deleted,
        ) ?? null
    );
  }, [db, student, year]);

  const defaults: StudentFormValues = useMemo(() => {
    const khmerSplit = student
      ? splitKhmerName(student.khmerName)
      : { lastName: '', firstName: '' };
    const latinSplit = student
      ? splitEnglishName(student.englishName)
      : { lastName: '', firstName: '' };

    return {
      studentCode: student?.studentCode ?? '',
      khmerLastName: khmerSplit.lastName,
      khmerFirstName: khmerSplit.firstName,
      latinLastName: latinSplit.lastName,
      latinFirstName: latinSplit.firstName,
      khmerName: student?.khmerName ?? '',
      englishName: student?.englishName ?? '',
      gender: student?.gender ?? 'MALE',
      dateOfBirth: student?.dateOfBirth ?? '2015-01-01',
      placeOfBirth: student?.placeOfBirth ?? '',
      birthAddress: student?.birthAddress ?? emptyAddress(dataset?.version ?? ''),
      nationality: student?.nationality ?? 'Khmer',
      phoneNumber: student?.phoneNumber ?? '',
      telegram: student?.telegram ?? '',
      enrollmentDate: student?.enrollmentDate ?? cambodiaToday(),
      status: student?.status ?? 'ACTIVE',
      gradeNumber: existingEnrollment?.gradeNumber ?? 7,
      classId: existingEnrollment?.classId ?? '',
      notes: student?.notes ?? '',
      address: student?.address ?? emptyAddress(dataset?.version ?? ''),
      guardianName: initialGuardian.name,
      guardianPhone: initialGuardian.phone,
      guardianRelationship: initialGuardian.relationship,
      guardianPrimary: initialGuardian.primary,
    };
  }, [student, existingEnrollment, dataset?.version, initialGuardian]);

  const form = useForm<StudentFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: defaults,
  });

  const gradeNumber = form.watch('gradeNumber');
  const filteredClasses = classes.filter((item) => item.gradeNumber === gradeNumber);

  async function onSubmit(values: StudentFormValues) {
    setBusy(true);
    setServerError(null);
    try {
      if (!year) throw new Error(t('years.noYears'));
      const parsed = formSchema.parse(values);
      const address = parsed.address as CambodiaAddress;
      const targetDb = db ?? getDb();
      const code =
        parsed.studentCode.trim() ||
        student?.studentCode ||
        nextStudentCode(school?.studentCodePrefix ?? 'DBT', targetDb.list('students').length);

      const computedKhmerName =
        [parsed.khmerLastName, parsed.khmerFirstName].filter(Boolean).join(' ').trim() ||
        parsed.khmerName.trim();
      const computedEnglishName =
        [parsed.latinLastName, parsed.latinFirstName].filter(Boolean).join(' ').trim() ||
        parsed.englishName.trim();

      let savedStudent: EntityOf<'students'>;
      if (student) {
        savedStudent = await targetDb.repos.students.update(student.id, {
          studentCode: code,
          khmerName: computedKhmerName,
          englishName: computedEnglishName,
          gender: parsed.gender,
          dateOfBirth: parsed.dateOfBirth,
          placeOfBirth: parsed.placeOfBirth,
          birthAddress: parsed.birthAddress,
          nationality: parsed.nationality,
          phoneNumber: parsed.phoneNumber.trim(),
          telegram: parsed.telegram.trim(),
          enrollmentDate: parsed.enrollmentDate,
          status: parsed.status,
          notes: parsed.notes,
          address: { ...address, datasetVersion: dataset?.version ?? address.datasetVersion },
        });
      } else {
        const createInput: CreateInput<'students'> = {
          studentCode: code,
          khmerName: computedKhmerName,
          englishName: computedEnglishName,
          gender: parsed.gender,
          dateOfBirth: parsed.dateOfBirth,
          placeOfBirth: parsed.placeOfBirth,
          birthAddress: parsed.birthAddress,
          nationality: parsed.nationality,
          phoneNumber: parsed.phoneNumber.trim(),
          telegram: parsed.telegram.trim(),
          address: { ...address, datasetVersion: dataset?.version ?? address.datasetVersion },
          photoFileId: null,
          enrollmentDate: parsed.enrollmentDate,
          status: parsed.status,
          notes: parsed.notes,
          documentFileIds: [],
          emergencyContacts: [],
        };
        savedStudent = await targetDb.repos.students.create(createInput);
      }

      if (existingEnrollment) {
        await targetDb.repos.studentEnrollments.update(existingEnrollment.id, {
          gradeNumber: parsed.gradeNumber,
          classId: parsed.classId || null,
          status:
            parsed.status === 'ACTIVE'
              ? 'ACTIVE'
              : parsed.status === 'TRANSFERRED'
                ? 'TRANSFERRED'
                : parsed.status === 'WITHDRAWN'
                  ? 'WITHDRAWN'
                  : 'COMPLETED',
          endedAt: parsed.status === 'ACTIVE' ? null : cambodiaToday(),
          outcome: parsed.status === 'GRADUATED' ? 'GRADUATED' : null,
        });
      } else {
        await targetDb.repos.studentEnrollments.create({
          studentId: savedStudent.id,
          academicYearId: year.id,
          gradeNumber: parsed.gradeNumber,
          classId: parsed.classId || null,
          status: parsed.status === 'ACTIVE' ? 'ACTIVE' : 'COMPLETED',
          enrolledAt: parsed.enrollmentDate,
          endedAt: parsed.status === 'ACTIVE' ? null : cambodiaToday(),
          outcome: parsed.status === 'GRADUATED' ? 'GRADUATED' : null,
          notes: '',
        });
      }

      // Guardian: created or updated and guaranteed linked with the student
      if (initialGuardian.id && initialGuardian.linkId) {
        await targetDb.repos.guardians.update(initialGuardian.id, {
          khmerName: parsed.guardianName.trim(),
          phone: parsed.guardianPhone.trim(),
        });
        await targetDb.repos.studentGuardians.update(initialGuardian.linkId, {
          relationship: parsed.guardianRelationship as 'MOTHER',
          isPrimary: parsed.guardianPrimary,
        });
      } else {
        const createdGuardian = await targetDb.repos.guardians.create({
          khmerName: parsed.guardianName.trim(),
          englishName: '',
          gender: null,
          phone: parsed.guardianPhone.trim(),
          alternatePhone: '',
          occupation: '',
          hasSeparateAddress: false,
          address: { ...address, datasetVersion: dataset?.version ?? address.datasetVersion },
          notes: '',
          photoFileId: null,
        });
        const hasPrimary = targetDb
          .list('studentGuardians')
          .some((link) => link.studentId === savedStudent.id && link.isPrimary && !link.deleted);
        await targetDb.repos.studentGuardians.create({
          studentId: savedStudent.id,
          guardianId: createdGuardian.id,
          relationship: parsed.guardianRelationship as 'MOTHER',
          isPrimary: parsed.guardianPrimary || !hasPrimary,
          isEmergency: true,
          priority: 1,
          notes: '',
        });
      }

      toast.success(t('common.savedLocally'));
      onSaved?.(savedStudent);
      onClose();
    } catch (error) {
      setServerError(errorMessage(error));
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const STEPS = [
    { id: 'identity', title: t('students.stepIdentity'), description: t('students.subtitle') },
    { id: 'enrollment', title: t('students.stepEnrollment'), description: year?.label },
    { id: 'contact', title: t('students.address'), description: t('students.contactHint') },
    { id: 'guardian', title: t('guardians.title'), description: t('students.guardianStepHint') },
  ];

  const stepFields: (keyof StudentFormValues)[][] = [
    [
      'studentCode',
      'khmerLastName',
      'khmerFirstName',
      'latinLastName',
      'latinFirstName',
      'gender',
      'dateOfBirth',
      'placeOfBirth',
      'nationality',
    ],
    ['enrollmentDate', 'gradeNumber', 'classId', 'status', 'notes'],
    ['address', 'phoneNumber', 'telegram'],
    ['guardianName', 'guardianPhone', 'guardianRelationship', 'guardianPrimary'],
  ];
  const currentValues = form.watch();
  const parsedForErrors = formSchema.safeParse(currentValues);
  const stepErrors: string[][] = STEPS.map(() => []);
  if (!parsedForErrors.success)
    for (const issue of parsedForErrors.error.issues) {
      const field = String(issue.path[0]);
      const index = stepFields.findIndex((fields) =>
        fields.includes(field as keyof StudentFormValues),
      );
      if (index >= 0 && (saveAttempted || index <= maxReached)) {
        let fieldName = field;
        if (field === 'address') fieldName = t('common.address');
        else if (field === 'guardianName') fieldName = t('guardians.khmerName');
        else if (field === 'guardianPhone') fieldName = t('common.phone');
        else if (field === 'guardianRelationship') fieldName = t('students.relationship');
        else if (field === 'phoneNumber') fieldName = t('students.phone', 'Phone');
        else if (field === 'telegram') fieldName = 'Telegram';
        else fieldName = t(`students.${field}`, { defaultValue: field });

        stepErrors[index]!.push(
          `${fieldName}: ${translateValidationMessage(issue.message, language)}`,
        );
      }
    }
  const canNext = async (): Promise<boolean> => {
    return form.trigger(stepFields[step]);
  };

  async function goNext() {
    if (await canNext()) {
      setStep((value) => {
        const next = Math.min(value + 1, STEPS.length - 1);
        setMaxReached((prev) => Math.max(prev, next));
        return next;
      });
    }
  }

  async function handleSave() {
    setSaveAttempted(true);
    const valid = await form.trigger();
    if (!valid) {
      const validation = formSchema.safeParse(form.getValues());
      const firstField = validation.success ? null : String(validation.error.issues[0]?.path[0]);
      const invalidStep = firstField
        ? stepFields.findIndex((fields) => fields.includes(firstField as keyof StudentFormValues))
        : 0;
      setStep(Math.max(0, invalidStep));
      toast.error(t('validation.pleaseCheckFields') || 'Please check highlighted fields.');
      return;
    }
    await form.handleSubmit(onSubmit)();
  }

  async function handleStepChange(targetStep: number) {
    if (targetStep > step && !(await canNext())) return;
    setStep(targetStep);
    setMaxReached((prev) => Math.max(prev, targetStep));
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if (e.defaultPrevented) return;
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement && step < STEPS.length - 1) {
          e.preventDefault();
          void goNext();
        }
      }}
    >
      <FormCard>
        <StepFormShell
          steps={STEPS}
          activeIndex={step}
          stepErrors={stepErrors}
          maxIndex={maxReached}
          showSummary={saveAttempted}
          onStepChange={handleStepChange}
          footer={
            <div className="flex flex-col-reverse items-stretch gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="hidden max-w-sm text-[11px] leading-snug text-muted-foreground sm:block">
                {translateValidationMessage(t('common.savedLocalHint'), language)}
              </p>
              <div className="flex items-center gap-2 sm:ml-auto">
                <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
                  {t('common.cancel')}
                </Button>
                {step > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep((value) => value - 1)}
                    disabled={busy}
                  >
                    {t('common.back')}
                  </Button>
                ) : null}
                {step < STEPS.length - 1 ? (
                  <Button
                    key="next-btn"
                    type="button"
                    onClick={() => void goNext()}
                    disabled={busy}
                  >
                    {t('common.next')}
                  </Button>
                ) : (
                  <Button
                    key="save-btn"
                    type="button"
                    onClick={() => void handleSave()}
                    loading={busy}
                  >
                    {t('common.save')}
                  </Button>
                )}
              </div>
            </div>
          }
        >
          {step === 0 ? (
            <StepBody title={t('students.stepIdentity')} description={t('students.identityHint')}>
              <FormGrid>
                <Field
                  label={t('students.code')}
                  error={form.formState.errors.studentCode?.message}
                  hint={t('students.codeHint')}
                >
                  <Input {...form.register('studentCode')} placeholder="DBT-2026-0001" />
                </Field>
                <div className="sm:col-span-2">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field
                      label={t('students.khmerLastName', 'គោត្តនាម (ខ្មែរ)')}
                      required
                      error={form.formState.errors.khmerLastName?.message}
                    >
                      <Input
                        {...form.register('khmerLastName')}
                        placeholder="ឧ. ម៉ក់"
                        autoFocus
                      />
                    </Field>
                    <Field
                      label={t('students.khmerFirstName', 'នាម (ខ្មែរ)')}
                      required
                      error={form.formState.errors.khmerFirstName?.message}
                    >
                      <Input
                        {...form.register('khmerFirstName')}
                        placeholder="ឧ. រក្សា"
                      />
                    </Field>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field
                      label={t('students.latinLastName', 'គោត្តនាម (ឡាតាំង)')}
                      error={form.formState.errors.latinLastName?.message}
                    >
                      <Input
                        {...form.register('latinLastName')}
                        placeholder="e.g. MORK"
                      />
                    </Field>
                    <Field
                      label={t('students.latinFirstName', 'នាម (ឡាតាំង)')}
                      error={form.formState.errors.latinFirstName?.message}
                    >
                      <Input
                        {...form.register('latinFirstName')}
                        placeholder="e.g. RAKSA"
                      />
                    </Field>
                  </div>
                </div>
                <Field label={t('students.gender')} required>
                  <Controller
                    control={form.control}
                    name="gender"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(['MALE', 'FEMALE', 'OTHER'] as const).map((value) => (
                            <SelectItem key={value} value={value}>
                              {t(`genders.${value}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                <Field
                  label={t('students.dateOfBirth')}
                  required
                  error={form.formState.errors.dateOfBirth?.message}
                >
                  <DateOfBirthPicker
                    value={form.watch('dateOfBirth')}
                    onChange={(value) =>
                      form.setValue('dateOfBirth', value, { shouldValidate: true })
                    }
                  />
                </Field>
                <Field label={t('students.nationality')}>
                  <Input {...form.register('nationality')} />
                </Field>
                <div className="sm:col-span-2 space-y-2 rounded-lg border border-border/60 bg-muted/20 p-3">
                  <span className="text-xs font-semibold text-foreground">
                    {t('students.placeOfBirth', 'Place of Birth')}
                  </span>
                  <Controller
                    control={form.control}
                    name="birthAddress"
                    render={({ field }) => (
                      <AddressFields
                        value={(field.value as CambodiaAddress) ?? emptyAddress(dataset?.version ?? '')}
                        onChange={(addr) => {
                          field.onChange(addr);
                          const formatted = formatAddress(addr, language);
                          if (formatted && formatted !== '—') {
                            form.setValue('placeOfBirth', formatted, { shouldValidate: true });
                          }
                        }}
                      />
                    )}
                  />
                  <div className="pt-1">
                    <Field
                      label={t(
                        'students.placeOfBirthCustom',
                        'ទីកន្លែងកំណើតលម្អិត / សង្ខេប (Place of Birth text / detail)',
                      )}
                      error={form.formState.errors.placeOfBirth?.message}
                    >
                      <Input
                        {...form.register('placeOfBirth')}
                        placeholder="ភូមិ... ឃុំ... ស្រុក... ខេត្ត..."
                      />
                    </Field>
                  </div>
                </div>
              </FormGrid>
            </StepBody>
          ) : null}

          {step === 1 ? (
            <StepBody title={t('students.stepEnrollment')} description={year?.label}>
              <FormGrid>
                <Field label={t('students.enrollmentDate')} required>
                  <Input type="date" {...form.register('enrollmentDate')} />
                </Field>
                <Field label={t('students.studentStatus')} hint={t('students.statusHint')}>
                  <Controller
                    control={form.control}
                    name="status"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(['ACTIVE', 'TRANSFERRED', 'GRADUATED', 'WITHDRAWN'] as const).map(
                            (value) => (
                              <SelectItem key={value} value={value}>
                                {t(`status.${value}`)}
                              </SelectItem>
                            ),
                          )}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                <Field label={t('students.currentGrade')} required>
                  <Controller
                    control={form.control}
                    name="gradeNumber"
                    render={({ field }) => (
                      <Select
                        value={String(field.value)}
                        onValueChange={(value) => {
                          field.onChange(Number(value));
                          form.setValue('classId', '');
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SCHOOL_LEVELS.map((level) => (
                            <SelectGroup key={level}>
                              <SelectLabel>{t(schoolLevelLabelKey(level))}</SelectLabel>
                              {SCHOOL_LEVEL_GRADES[level].map((grade) => (
                                <SelectItem key={grade} value={String(grade)}>
                                  {gradeLabel(grade)}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                <Field label={t('students.currentClass')}>
                  <Controller
                    control={form.control}
                    name="classId"
                    render={({ field }) => (
                      <Select
                        value={field.value || 'NONE'}
                        onValueChange={(value) => field.onChange(value === 'NONE' ? '' : value)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={t('classes.title')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NONE">{t('common.noneSelected')}</SelectItem>
                          {filteredClasses.map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              {classLabel(item)} · {item.room || '—'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
              </FormGrid>
            </StepBody>
          ) : null}

          {step === 2 ? (
            <StepBody title={t('students.address')} description={t('students.addressHint')}>
              <FormGrid>
                <Field
                  label={t('students.phone', 'លេខទូរស័ព្ទសិស្ស (Student Phone)')}
                  error={form.formState.errors.phoneNumber?.message}
                  hint="Optional"
                >
                  <Input
                    {...form.register('phoneNumber')}
                    placeholder="012 345 678"
                    inputMode="tel"
                  />
                </Field>
                <Field
                  label={t('students.telegram', 'តេឡេក្រាម (Telegram)')}
                  error={form.formState.errors.telegram?.message}
                  hint="Optional"
                >
                  <Input
                    {...form.register('telegram')}
                    placeholder="@username or phone"
                  />
                </Field>
              </FormGrid>
              <div className="space-y-2 pt-2">
                <span className="text-xs font-semibold text-foreground">
                  {t('students.currentAddress', 'អាសយដ្ឋានបច្ចុប្បន្ន (Current Address)')}
                </span>
                <Controller
                  control={form.control}
                  name="address"
                  render={({ field }) => (
                    <AddressFields value={field.value as CambodiaAddress} onChange={field.onChange} />
                  )}
                />
              </div>
              <Field label={t('common.notes')}>
                <Textarea {...form.register('notes')} rows={3} />
              </Field>
            </StepBody>
          ) : null}

          {step === 3 ? (
            <StepBody title={t('guardians.title')} description={t('students.guardianStepHint')}>
              <FormGrid>
                <Field
                  label={t('guardians.khmerName')}
                  required
                  error={form.formState.errors.guardianName?.message}
                >
                  <Input
                    {...form.register('guardianName')}
                    placeholder={t('guardians.namePlaceholder')}
                  />
                </Field>
                <Field
                  label={t('common.phone')}
                  required
                  error={form.formState.errors.guardianPhone?.message}
                >
                  <Input
                    {...form.register('guardianPhone')}
                    inputMode="tel"
                  />
                </Field>
                <Field label={t('students.relationship')} htmlFor="guardian-relationship">
                  <Controller
                    control={form.control}
                    name="guardianRelationship"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="guardian-relationship">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {RELATIONSHIP_OPTIONS.map((value) => (
                            <SelectItem key={value} value={value}>
                              {t(`relationships.${value}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                <div className="flex items-end">
                  <Controller
                    control={form.control}
                    name="guardianPrimary"
                    render={({ field }) => (
                      <label className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={(checked) => field.onChange(checked === true)}
                        />
                        {t('guardians.primaryGuardian')}
                      </label>
                    )}
                  />
                </div>
              </FormGrid>
              <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                {t('guardians.inlineHint')}
              </p>
            </StepBody>
          ) : null}

          {serverError ? (
            <p
              className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {serverError}
            </p>
          ) : null}
        </StepFormShell>
      </FormCard>
    </form>
  );
}

export type { Student };
