import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Check, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/primitives';
import { AddressFields } from '@/components/forms/address-fields';
import { Field, FormGrid } from '@/components/forms/field';
import { useAddressDataset } from '@/hooks/use-address-data';
import { emptyAddress } from '@/data/cambodia';
import { cambodiaToday, addDaysOnly, generateAcademicYearLabel, isValidDateOnly } from '@/lib/date';
import { runSetup } from '@/services/runtime';
import { errorMessage } from '@/lib/utils';
import type { CambodiaAddress } from '@/types/domain';

export function SetupWizard() {
  const { t } = useTranslation();
  const { dataset } = useAddressDataset();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [schoolNameKm, setSchoolNameKm] = useState('សាលាដុនបូស្កូ ទឹកថ្លា');
  const [schoolNameEn, setSchoolNameEn] = useState('Don Bosco School Teuk Thla');
  const [principalName, setPrincipalName] = useState('');
  const [schoolPhone, setSchoolPhone] = useState('');
  const [schoolEmail, setSchoolEmail] = useState('');
  const [prefix, setPrefix] = useState('DBT');
  const [address, setAddress] = useState<CambodiaAddress>(emptyAddress(dataset?.version ?? ''));

  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');

  const [yearStart, setYearStart] = useState(cambodiaToday());
  const [yearEnd, setYearEnd] = useState(addDaysOnly(cambodiaToday(), 300));
  const [seedSubjects, setSeedSubjects] = useState(true);

  const label = generateAcademicYearLabel(yearStart, yearEnd);

  const schoolIssues = [
    ...(schoolNameKm.trim().length < 2 ? [t('settings.schoolNameKm')] : []),
    ...(schoolNameEn.trim().length < 2 ? [t('settings.schoolNameEn')] : []),
    ...(adminName.trim().length < 2 ? [t('setup.adminName')] : []),
    ...(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail) ? [t('setup.adminEmail')] : []),
    ...(schoolEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(schoolEmail) ? [t('settings.email')] : []),
    ...(passphrase.length < 8 ? [t('validation.passphraseMinimum')] : []),
    ...(passphrase !== confirm ? [t('validation.passphraseMismatch')] : []),
  ];
  const yearIssues = !isValidDateOnly(yearStart) || !isValidDateOnly(yearEnd) || yearEnd <= yearStart ? [t('validation.yearDates')] : [];
  function validateStep() {
    const target = schoolIssues.length ? 0 : step;
    const issues = target === 0 ? schoolIssues : yearIssues;
    if (!issues.length) { setError(null); return true; }
    setStep(target);
    setError(`${t('validation.stepNumber', { number: target + 1, title: t(target === 0 ? 'setup.stepSchool' : 'setup.stepYear') })}: ${issues.join(' · ')}`);
    return false;
  }

  async function submit() {
    if (!validateStep()) return;
    setBusy(true);
    setError(null);
    try {
      await runSetup({
        schoolNameKm,
        schoolNameEn,
        principalName,
        schoolPhone,
        schoolEmail,
        address: {
          ...address,
          datasetVersion: dataset?.version ?? '',
        },
        studentCodePrefix: prefix,
        adminName,
        adminEmail,
        passphrase,
        academicYearStart: yearStart,
        academicYearEnd: yearEnd,
        seedSubjects,
      });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/8 via-background to-background px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <header className="text-center">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ShieldCheck className="size-6" />
          </div>
          <h1 className="text-2xl font-semibold">{t('setup.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('setup.subtitle')}</p>
        </header>

        <div className="flex items-center justify-center gap-2">
          {[t('setup.stepSchool'), t('setup.stepYear')].map((title, index) => (
            <div key={title} className="flex items-center gap-2">
              <div
                className={`flex size-6 items-center justify-center rounded-full text-xs font-semibold ${
                  index <= step
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {index < step ? <Check className="size-3.5" /> : index + 1}
              </div>
              <span className="text-xs text-muted-foreground">{title}</span>
              {index === 0 ? <div className="h-px w-8 bg-border" /> : null}
            </div>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{step === 0 ? t('setup.stepSchool') : t('setup.stepYear')}</CardTitle>
            <CardDescription>{t('setup.step', { current: step + 1, total: 2 })}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {step === 0 ? (
              <>
                <FormGrid>
                  <Field label={t('setup.schoolNameKm')} required>
                    <Input
                      value={schoolNameKm}
                      onChange={(event) => setSchoolNameKm(event.target.value)}
                    />
                  </Field>
                  <Field label={t('setup.schoolNameEn')} required>
                    <Input
                      value={schoolNameEn}
                      onChange={(event) => setSchoolNameEn(event.target.value)}
                    />
                  </Field>
                  <Field label={t('setup.principal')}>
                    <Input
                      value={principalName}
                      onChange={(event) => setPrincipalName(event.target.value)}
                    />
                  </Field>
                  <Field label={t('setup.schoolPhone')}>
                    <Input
                      value={schoolPhone}
                      onChange={(event) => setSchoolPhone(event.target.value)}
                    />
                  </Field>
                  <Field label={t('setup.schoolEmail')}>
                    <Input
                      type="email"
                      value={schoolEmail}
                      onChange={(event) => setSchoolEmail(event.target.value)}
                    />
                  </Field>
                  <Field label={t('setup.studentCodePrefix')} hint="e.g. DBT">
                    <Input
                      value={prefix}
                      maxLength={10}
                      onChange={(event) => setPrefix(event.target.value.toUpperCase())}
                    />
                  </Field>
                </FormGrid>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">{t('setup.schoolAddress')}</h3>
                  <AddressFields value={address} onChange={setAddress} />
                </div>

                <div className="rounded-lg border bg-muted/30 p-4">
                  <h3 className="text-sm font-semibold">{t('setup.createPassphrase')}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t('setup.passphraseWarning')}
                  </p>
                  <FormGrid className="mt-3">
                    <Field label={t('auth.passphrase')} required hint={t('auth.passphraseHint')}>
                      <Input
                        type="password"
                        value={passphrase}
                        autoComplete="new-password"
                        onChange={(event) => setPassphrase(event.target.value)}
                      />
                    </Field>
                    <Field
                      label={t('auth.confirmPassphrase')}
                      required
                      error={
                        confirm && confirm !== passphrase ? t('auth.wrongPassphrase') : undefined
                      }
                    >
                      <Input
                        type="password"
                        value={confirm}
                        autoComplete="new-password"
                        onChange={(event) => setConfirm(event.target.value)}
                      />
                    </Field>
                    <Field label={t('users.displayName')} required>
                      <Input
                        value={adminName}
                        onChange={(event) => setAdminName(event.target.value)}
                      />
                    </Field>
                    <Field label={t('users.email')} required>
                      <Input
                        type="email"
                        value={adminEmail}
                        onChange={(event) => setAdminEmail(event.target.value)}
                        placeholder="admin@school.edu.kh"
                      />
                    </Field>
                  </FormGrid>
                </div>
              </>
            ) : (
              <>
                <FormGrid>
                  <Field label={t('setup.yearStart')} required>
                    <Input
                      type="date"
                      value={yearStart}
                      onChange={(event) => setYearStart(event.target.value)}
                    />
                  </Field>
                  <Field label={t('setup.yearEnd')} required>
                    <Input
                      type="date"
                      value={yearEnd}
                      onChange={(event) => setYearEnd(event.target.value)}
                    />
                  </Field>
                  <Field label={t('setup.yearLabel')} hint={t('setup.yearAutoLabel')}>
                    <Input value={label} readOnly className="bg-muted/40" />
                  </Field>
                </FormGrid>
                {yearEnd <= yearStart ? (
                  <p className="text-sm text-destructive">{t('validation.endBeforeStart')}</p>
                ) : null}
                <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
                  <Checkbox
                    checked={seedSubjects}
                    onCheckedChange={(checked) => setSeedSubjects(checked === true)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block font-medium">{t('subjects.title')}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t('setup.starterHint')}
                    </span>
                  </span>
                </label>
                <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  {t('setup.driveLater')}
                </p>
              </>
            )}

            {error ? (
              <p
                className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {error}
              </p>
            ) : null}

            <div className="flex justify-between gap-2">
              <Button
                variant="outline"
                onClick={() => setStep((value) => Math.max(0, value - 1))}
                disabled={step === 0 || busy}
              >
                <ArrowLeft className="size-4" />
                {t('common.back')}
              </Button>
              {step === 0 ? (
                <Button
                  onClick={() => {
                    if (validateStep()) setStep(1);
                  }}
                  disabled={busy}
                >
                  {t('common.continue')}
                  <ArrowRight className="size-4" />
                </Button>
              ) : (
                <Button onClick={submit} disabled={busy} loading={busy}>
                  {busy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      {t('setup.creating')}
                    </>
                  ) : (
                    t('setup.finish')
                  )}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
