import type { CambodiaAddress } from '@/types/domain';

/**
 * Cambodia administrative hierarchy: Province/Capital → District/Khan →
 * Commune/Sangkat → Village.
 *
 * The bundled dataset is complete for all 25 provinces (203 districts,
 * 1,646 communes, 14,372 villages) and is versioned. It is loaded lazily so
 * the main application bundle stays small while remaining fully offline.
 *
 * Source and provenance: see data/cambodia/address-data.json and
 * docs/ADDRESS_DATA.md. Historical records keep a label snapshot, so an
 * address remains readable if a later dataset update removes a village.
 */

export interface Village {
  code: string;
  km: string;
  en: string;
}

export interface Commune {
  code: string;
  km: string;
  en: string;
  type: string;
  villages: Village[];
}

export interface District {
  code: string;
  km: string;
  en: string;
  type: string;
  communes: Commune[];
}

export interface Province {
  code: string;
  km: string;
  en: string;
  type: string;
  districts: District[];
}

export interface AddressDataset {
  version: string;
  generatedAt: string;
  source: string;
  counts: {
    provinces: number;
    districts: number;
    communes: number;
    villages: number;
  };
  provinces: Province[];
}

let cached: AddressDataset | null = null;
let loading: Promise<AddressDataset> | null = null;

export async function loadAddressDataset(): Promise<AddressDataset> {
  if (cached) return cached;
  if (!loading) {
    loading = import('./address-data.json')
      .then((module) => {
        cached = module.default as AddressDataset;
        return cached;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}

/** Test/diagnostic hook; not used by the UI. */
export function setAddressDatasetForTesting(dataset: AddressDataset | null): void {
  cached = dataset;
}

export function getProvinces(dataset: AddressDataset): Province[] {
  return dataset.provinces;
}

export function findProvince(dataset: AddressDataset, code: string): Province | undefined {
  return dataset.provinces.find((province) => province.code === code);
}

export function findDistrict(
  dataset: AddressDataset,
  provinceCode: string,
  districtCode: string,
): District | undefined {
  return findProvince(dataset, provinceCode)?.districts.find((d) => d.code === districtCode);
}

export function findCommune(
  dataset: AddressDataset,
  provinceCode: string,
  districtCode: string,
  communeCode: string,
): Commune | undefined {
  return findDistrict(dataset, provinceCode, districtCode)?.communes.find(
    (c) => c.code === communeCode,
  );
}

export function getDistricts(dataset: AddressDataset, provinceCode: string): District[] {
  return findProvince(dataset, provinceCode)?.districts ?? [];
}

export function getCommunes(
  dataset: AddressDataset,
  provinceCode: string,
  districtCode: string,
): Commune[] {
  return findDistrict(dataset, provinceCode, districtCode)?.communes ?? [];
}

export function getVillages(
  dataset: AddressDataset,
  provinceCode: string,
  districtCode: string,
  communeCode: string,
): Village[] {
  return findCommune(dataset, provinceCode, districtCode, communeCode)?.villages ?? [];
}

export function emptyAddress(datasetVersion = ''): CambodiaAddress {
  return {
    provinceCode: '',
    districtCode: '',
    communeCode: '',
    villageCode: '',
    houseNumber: '',
    street: '',
    extra: '',
    snapshot: {
      provinceKm: '',
      provinceEn: '',
      districtKm: '',
      districtEn: '',
      communeKm: '',
      communeEn: '',
      villageKm: '',
      villageEn: '',
    },
    datasetVersion,
  };
}

/**
 * Cascading selection: when a parent changes, invalid descendants are cleared.
 * Returns a patched address that can never contain an orphaned child code.
 */
export function setProvince(
  dataset: AddressDataset,
  address: CambodiaAddress,
  provinceCode: string,
): CambodiaAddress {
  const province = findProvince(dataset, provinceCode);
  return {
    ...address,
    provinceCode,
    districtCode: '',
    communeCode: '',
    villageCode: '',
    snapshot: {
      ...address.snapshot,
      provinceKm: province?.km ?? '',
      provinceEn: province?.en ?? '',
      districtKm: '',
      districtEn: '',
      communeKm: '',
      communeEn: '',
      villageKm: '',
      villageEn: '',
    },
    datasetVersion: dataset.version,
  };
}

export function setDistrict(
  dataset: AddressDataset,
  address: CambodiaAddress,
  districtCode: string,
): CambodiaAddress {
  const district = findDistrict(dataset, address.provinceCode, districtCode);
  return {
    ...address,
    districtCode,
    communeCode: '',
    villageCode: '',
    snapshot: {
      ...address.snapshot,
      districtKm: district?.km ?? '',
      districtEn: district?.en ?? '',
      communeKm: '',
      communeEn: '',
      villageKm: '',
      villageEn: '',
    },
  };
}

export function setCommune(
  dataset: AddressDataset,
  address: CambodiaAddress,
  communeCode: string,
): CambodiaAddress {
  const commune = findCommune(
    dataset,
    address.provinceCode,
    address.districtCode,
    communeCode,
  );
  return {
    ...address,
    communeCode,
    villageCode: '',
    snapshot: {
      ...address.snapshot,
      communeKm: commune?.km ?? '',
      communeEn: commune?.en ?? '',
      villageKm: '',
      villageEn: '',
    },
  };
}

export function setVillage(
  dataset: AddressDataset,
  address: CambodiaAddress,
  villageCode: string,
): CambodiaAddress {
  const village = getVillages(
    dataset,
    address.provinceCode,
    address.districtCode,
    address.communeCode,
  ).find((v) => v.code === villageCode);
  return {
    ...address,
    villageCode,
    snapshot: {
      ...address.snapshot,
      villageKm: village?.km ?? '',
      villageEn: village?.en ?? '',
    },
  };
}

/** True when every selected code still resolves inside its parent. */
export function isAddressCascadeValid(dataset: AddressDataset, address: CambodiaAddress): boolean {
  if (address.districtCode && !findDistrict(dataset, address.provinceCode, address.districtCode)) {
    return false;
  }
  if (
    address.communeCode &&
    !findCommune(dataset, address.provinceCode, address.districtCode, address.communeCode)
  ) {
    return false;
  }
  if (
    address.villageCode &&
    !getVillages(dataset, address.provinceCode, address.districtCode, address.communeCode).some(
      (v) => v.code === address.villageCode,
    )
  ) {
    return false;
  }
  return true;
}

export function formatAddress(address: CambodiaAddress, language: 'km' | 'en'): string {
  const parts = language === 'km'
    ? [
        address.houseNumber,
        address.street,
        address.snapshot.villageKm,
        address.snapshot.communeKm,
        address.snapshot.districtKm,
        address.snapshot.provinceKm,
      ]
    : [
        address.houseNumber,
        address.street,
        address.snapshot.villageEn,
        address.snapshot.communeEn,
        address.snapshot.districtEn,
        address.snapshot.provinceEn,
      ];
  const rendered = parts.filter((part) => part && part.trim().length > 0).join(', ');
  if (!rendered) return '—';
  return address.extra ? `${rendered} (${address.extra})` : rendered;
}

/** Locates the full path for a code, used for edit forms and exports. */
export function describeAddress(
  dataset: AddressDataset,
  address: CambodiaAddress,
): { province?: Province; district?: District; commune?: Commune; village?: Village } {
  const province = findProvince(dataset, address.provinceCode);
  const district = province?.districts.find((d) => d.code === address.districtCode);
  const commune = district?.communes.find((c) => c.code === address.communeCode);
  const village = commune?.villages.find((v) => v.code === address.villageCode);
  return { province, district, commune, village };
}
