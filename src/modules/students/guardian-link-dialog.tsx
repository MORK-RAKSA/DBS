import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { Checkbox } from '@/components/ui/primitives';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/primitives';
import { Field, FormGrid } from '@/components/forms/field';
import { useCollection } from '@/hooks/use-data';
import { emptyAddress } from '@/data/cambodia';
import { getDb } from '@/services/runtime';
import { errorMessage } from '@/lib/utils';
import type { CambodiaAddress } from '@/types/domain';

const RELATIONSHIPS = [
  'FATHER',
  'MOTHER',
  'GRANDFATHER',
  'GRANDMOTHER',
  'UNCLE',
  'AUNT',
  'SIBLING',
  'GUARDIAN',
  'OTHER',
] as const;

export function GuardianLinkDialog({
  studentId,
  onClose,
}: {
  studentId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const guardians = useCollection('guardians');
  const links = useCollection('studentGuardians');
  const students = useCollection('students');
  const [tab, setTab] = useState<'existing' | 'new'>('existing');
  const [guardianId, setGuardianId] = useState('');
  const [relationship, setRelationship] = useState<(typeof RELATIONSHIPS)[number]>('MOTHER');
  const [isPrimary, setIsPrimary] = useState(false);
  const [isEmergency, setIsEmergency] = useState(true);
  const [khmerName, setKhmerName] = useState('');
  const [englishName, setEnglishName] = useState('');
  const [phone, setPhone] = useState('');
  const [occupation, setOccupation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const linkedIds = useMemo(
    () => new Set(links.filter((link) => link.studentId === studentId).map((link) => link.guardianId)),
    [links, studentId],
  );
  const available = guardians.filter((guardian) => !linkedIds.has(guardian.id));
  const student = students.find((item) => item.id === studentId);
  const hasPrimary = links.some((link) => link.studentId === studentId && link.isPrimary);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      let targetId = guardianId;
      if (tab === 'new') {
        const created = await db.repos.guardians.create({
          khmerName,
          englishName,
          gender: null,
          phone,
          alternatePhone: '',
          occupation,
          hasSeparateAddress: false,
          address: {
            ...emptyAddress(student?.address.datasetVersion ?? ''),
            snapshot: student?.address.snapshot ?? emptyAddress().snapshot,
          } as CambodiaAddress,
          notes: '',
          photoFileId: null,
        });
        targetId = created.id;
      }
      if (!targetId) throw new Error(t('guardians.linkStudent'));
      await db.repos.studentGuardians.create({
        studentId,
        guardianId: targetId,
        relationship,
        isPrimary: isPrimary && !hasPrimary,
        isEmergency,
        priority: hasPrimary ? 2 : 1,
        notes: '',
      });
      toast.success(t('guardians.linkSuccess'));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{t('students.addGuardian')}</DialogTitle>
        <DialogDescription>{student?.khmerName}</DialogDescription>
      </DialogHeader>
      <Tabs value={tab} onValueChange={(value) => setTab(value as 'existing' | 'new')}>
        <TabsList className="w-full">
          <TabsTrigger value="existing" className="flex-1">
            {t('guardians.title')}
          </TabsTrigger>
          <TabsTrigger value="new" className="flex-1">
            {t('guardians.add')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="existing">
          <Field label={t('guardians.selectExisting')}>
            <Combobox
              options={available.map((guardian) => ({
                value: guardian.id,
                label: guardian.khmerName,
                hint: `${guardian.phone} · ${guardian.englishName || ''}`,
              }))}
              value={guardianId}
              onChange={setGuardianId}
              placeholder={t('guardians.selectExisting')}
            />
          </Field>
        </TabsContent>
        <TabsContent value="new" className="space-y-3">
          <FormGrid>
            <Field label={t('guardians.khmerName')} required>
              <Input value={khmerName} onChange={(event) => setKhmerName(event.target.value)} />
            </Field>
            <Field label={t('guardians.englishName')}>
              <Input value={englishName} onChange={(event) => setEnglishName(event.target.value)} />
            </Field>
            <Field label={t('common.phone')} required>
              <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
            </Field>
            <Field label={t('guardians.occupation')}>
              <Input value={occupation} onChange={(event) => setOccupation(event.target.value)} />
            </Field>
          </FormGrid>
        </TabsContent>
      </Tabs>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label={t('students.relationship')}>
          <Select value={relationship} onValueChange={(value) => setRelationship(value as typeof relationship)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RELATIONSHIPS.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`relationships.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="space-y-2 pt-6">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={isPrimary && !hasPrimary}
              disabled={hasPrimary}
              onCheckedChange={(checked) => setIsPrimary(checked === true)}
            />
            <span>
              {t('guardians.primaryGuardian')}
              {hasPrimary ? (
                <span className="block text-[11px] text-muted-foreground">
                  {t('guardians.primaryGuardian')} ✓
                </span>
              ) : null}
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isEmergency} onCheckedChange={(checked) => setIsEmergency(checked === true)} />
            {t('students.emergency')}
          </label>
        </div>
      </div>

      {error ? (
        <p className="mt-3 rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p>
      ) : null}

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button
          onClick={submit}
          loading={busy}
          disabled={tab === 'existing' ? !guardianId : !khmerName.trim() || !phone.trim()}
        >
          {t('common.save')}
        </Button>
      </DialogFooter>
      <p className="mt-2 text-[11px] text-muted-foreground">{t('guardians.siblingNote')}</p>
    </DialogContent>
  );
}
