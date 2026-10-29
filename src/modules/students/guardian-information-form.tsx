import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { FormCard } from '@/components/forms/record-form-layout';
import { Checkbox } from '@/components/ui/primitives';
import { Field, FormGrid } from '@/components/forms/field';
import { AddressFields } from '@/components/forms/address-fields';
import { emptyAddress } from '@/data/cambodia';
import { getDb } from '@/services/runtime';
import { errorMessage } from '@/lib/utils';
import type { CambodiaAddress, EntityOf } from '@/types/domain';

interface GuardianFormState {
  khmerName: string;
  englishName: string;
  phone: string;
  alternatePhone: string;
  occupation: string;
  hasSeparateAddress: boolean;
  address: CambodiaAddress;
  notes: string;
}

export function GuardianInformationForm({
  guardian,
  onClose,
}: {
  guardian: EntityOf<'guardians'> | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState<GuardianFormState>({
    khmerName: guardian?.khmerName ?? '',
    englishName: guardian?.englishName ?? '',
    phone: guardian?.phone ?? '',
    alternatePhone: guardian?.alternatePhone ?? '',
    occupation: guardian?.occupation ?? '',
    hasSeparateAddress: guardian?.hasSeparateAddress ?? false,
    address: guardian?.address ?? emptyAddress(),
    notes: guardian?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      if (guardian) {
        await db.repos.guardians.update(guardian.id, {
          khmerName: form.khmerName,
          englishName: form.englishName,
          phone: form.phone,
          alternatePhone: form.alternatePhone,
          occupation: form.occupation,
          hasSeparateAddress: form.hasSeparateAddress,
          address: form.address,
          notes: form.notes,
        });
      } else {
        await db.repos.guardians.create({
          khmerName: form.khmerName,
          englishName: form.englishName,
          gender: null,
          phone: form.phone,
          alternatePhone: form.alternatePhone,
          occupation: form.occupation,
          hasSeparateAddress: form.hasSeparateAddress,
          address: form.address,
          notes: form.notes,
          photoFileId: null,
        });
      }
      toast.success(t('common.savedLocally'));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormCard className="space-y-5">
      <div className="space-y-4">
        <FormGrid>
          <Field label={t('guardians.khmerName')} required>
            <Input
              value={form.khmerName}
              onChange={(event) => setForm({ ...form, khmerName: event.target.value })}
              autoFocus
            />
          </Field>
          <Field label={t('guardians.englishName')}>
            <Input
              value={form.englishName}
              onChange={(event) => setForm({ ...form, englishName: event.target.value })}
            />
          </Field>
          <Field label={t('common.phone')} required>
            <Input
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </Field>
          <Field label={t('guardians.alternatePhone')}>
            <Input
              value={form.alternatePhone}
              onChange={(event) => setForm({ ...form, alternatePhone: event.target.value })}
            />
          </Field>
          <Field label={t('guardians.occupation')}>
            <Input
              value={form.occupation}
              onChange={(event) => setForm({ ...form, occupation: event.target.value })}
            />
          </Field>
        </FormGrid>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={form.hasSeparateAddress}
              onCheckedChange={(checked) =>
                setForm({ ...form, hasSeparateAddress: checked === true })
              }
            />
            {t('guardians.separateAddress')}
          </label>
          {form.hasSeparateAddress ? (
            <AddressFields
              value={form.address}
              onChange={(address) => setForm({ ...form, address })}
            />
          ) : (
            <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              {t('guardians.sharedAddress')}
            </p>
          )}
        </div>
        <Field label={t('common.notes')}>
          <Textarea
            value={form.notes}
            onChange={(event) => setForm({ ...form, notes: event.target.value })}
            rows={2}
          />
        </Field>
        {error ? (
          <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p>
        ) : null}
      </div>
      <div className="-mx-5 -mb-6 flex flex-col-reverse items-stretch gap-2 border-t bg-card/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:items-center sm:justify-end sm:px-6">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button
          onClick={submit}
          loading={busy}
          disabled={!form.khmerName.trim() || !form.phone.trim()}
        >
          {t('common.save')}
        </Button>
      </div>
    </FormCard>
  );
}
