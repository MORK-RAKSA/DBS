import { z } from 'zod';
import type { FileStore } from '@/services/storage';
import { openJson, sealJson } from '@/services/crypto/vault';

/**
 * Local-only secrets (never synchronized to Google Drive, never in source).
 * Currently only an optional OAuth client secret for deployments whose Google
 * client type requires one at the token endpoint.
 */
const PATH = 'meta/secrets.json';
const AAD = 'auth:secrets';

const schema = z.object({
  googleClientSecret: z.string().default(''),
  /** Client ID the stored secret belongs to ('' = legacy record, unknown). */
  googleClientSecretFor: z.string().default(''),
});

type Secrets = z.infer<typeof schema>;

export async function readSecrets(store: FileStore): Promise<Secrets> {
  const raw = await store.readText(PATH);
  const parsed = await openJson<Secrets>(AAD, raw, { googleClientSecret: '', googleClientSecretFor: '' });
  const result = schema.safeParse(parsed);
  return result.success ? result.data : { googleClientSecret: '', googleClientSecretFor: '' };
}

export async function setGoogleClientSecret(
  store: FileStore,
  secret: string,
  clientId = '',
): Promise<void> {
  const existing = await readSecrets(store);
  const sealed = await sealJson(AAD, {
    ...existing,
    googleClientSecret: secret.trim(),
    googleClientSecretFor: secret.trim() ? clientId.trim() : '',
  });
  await store.writeText(PATH, sealed);
}

export async function hasGoogleClientSecret(store: FileStore): Promise<boolean> {
  return (await readSecrets(store)).googleClientSecret.length > 0;
}
