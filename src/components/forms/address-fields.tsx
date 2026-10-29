import { useTranslation } from 'react-i18next';
import { useAddressDataset } from '@/hooks/use-address-data';
import {
  getCommunes,
  getDistricts,
  getProvinces,
  getVillages,
  setCommune,
  setDistrict,
  setProvince,
  setVillage,
} from '@/data/cambodia';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Field } from './field';
import { FormGrid } from './field';
import type { CambodiaAddress } from '@/types/domain';
import { formatAddress } from '@/data/cambodia';

export function AddressFields({
  value,
  onChange,
  showExtra = false,
  disabled,
}: {
  value: CambodiaAddress;
  onChange: (address: CambodiaAddress) => void;
  showExtra?: boolean;
  disabled?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { dataset, error } = useAddressDataset();
  const language = i18n.language === 'km' ? 'km' : 'en';

  if (error) {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
        {t('address.loadError')} ({error})
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-16 animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    );
  }

  const provinces = getProvinces(dataset).map((province) => ({
    value: province.code,
    label: language === 'km' ? province.km : province.en,
    hint: language === 'km' ? province.en : province.km,
  }));
  const districts = getDistricts(dataset, value.provinceCode).map((district) => ({
    value: district.code,
    label: language === 'km' ? district.km : district.en,
    hint: `${language === 'km' ? district.en : district.km} · ${district.type}`,
  }));
  const communes = getCommunes(dataset, value.provinceCode, value.districtCode).map((commune) => ({
    value: commune.code,
    label: language === 'km' ? commune.km : commune.en,
    hint: language === 'km' ? commune.en : commune.km,
  }));
  const villages = getVillages(
    dataset,
    value.provinceCode,
    value.districtCode,
    value.communeCode,
  ).map((village) => ({
    value: village.code,
    label: language === 'km' ? village.km : village.en,
    hint: language === 'km' ? village.en : village.km,
  }));

  return (
    <div className="space-y-3">
      <FormGrid>
        <Field label={t('address.province')}>
          <Combobox
            options={provinces}
            value={value.provinceCode}
            onChange={(code) => onChange(setProvince(dataset, value, code))}
            placeholder={t('address.selectProvince')}
            searchPlaceholder={t('address.search')}
            emptyText={t('address.noOptions')}
            disabled={disabled}
          />
        </Field>
        <Field label={t('address.district')}>
          <Combobox
            options={districts}
            value={value.districtCode}
            onChange={(code) => onChange(setDistrict(dataset, value, code))}
            placeholder={t('address.selectDistrict')}
            searchPlaceholder={t('address.search')}
            emptyText={t('address.noOptions')}
            disabled={disabled || !value.provinceCode}
          />
        </Field>
        <Field label={t('address.commune')}>
          <Combobox
            options={communes}
            value={value.communeCode}
            onChange={(code) => onChange(setCommune(dataset, value, code))}
            placeholder={t('address.selectCommune')}
            searchPlaceholder={t('address.search')}
            emptyText={t('address.noOptions')}
            disabled={disabled || !value.districtCode}
          />
        </Field>
        <Field label={t('address.village')}>
          <Combobox
            options={villages}
            value={value.villageCode}
            onChange={(code) => onChange(setVillage(dataset, value, code))}
            placeholder={t('address.selectVillage')}
            searchPlaceholder={t('address.search')}
            emptyText={t('address.noOptions')}
            disabled={disabled || !value.communeCode}
          />
        </Field>
        <Field label={t('address.houseNumber')}>
          <Input
            value={value.houseNumber}
            onChange={(event) => onChange({ ...value, houseNumber: event.target.value })}
            disabled={disabled}
            maxLength={60}
          />
        </Field>
        <Field label={t('address.street')}>
          <Input
            value={value.street}
            onChange={(event) => onChange({ ...value, street: event.target.value })}
            disabled={disabled}
            maxLength={160}
          />
        </Field>
      </FormGrid>
      {showExtra ? (
        <Field label={t('address.extra')}>
          <Input
            value={value.extra}
            onChange={(event) => onChange({ ...value, extra: event.target.value })}
            disabled={disabled}
            maxLength={500}
          />
        </Field>
      ) : null}
      {value.snapshot.provinceKm ? (
        <p className="text-xs text-muted-foreground">
          {formatAddress(value, language)} · {t('address.datasetVersion', { version: dataset.version })}
        </p>
      ) : null}
    </div>
  );
}
