import { useEffect, useState } from 'react';
import { loadAddressDataset, type AddressDataset } from '@/data/cambodia';

let datasetPromise: Promise<AddressDataset> | null = null;

export function useAddressDataset(): { dataset: AddressDataset | null; error: string | null } {
  const [dataset, setDataset] = useState<AddressDataset | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!datasetPromise) datasetPromise = loadAddressDataset();
    datasetPromise
      .then((loaded) => {
        if (active) setDataset(loaded);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Address dataset failed');
      });
    return () => {
      active = false;
    };
  }, []);

  return { dataset, error };
}
