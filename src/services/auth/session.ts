import { z } from 'zod';
import { nowIso } from '@/lib/date';
import type { FileStore } from '@/services/storage';
import { openJson, sealJson } from '@/services/crypto/vault';
import type { Actor } from '@/services/db/repository';
import { roleSchema, type Role } from '@/types/domain';

const SESSION_PATH = 'meta/session.json';
const SESSION_AAD = 'auth:session';
const TOKEN_PATH = 'meta/oauth.json';

export const sessionSchema = z.object({
  userId: z.string().uuid(),
  googleSub: z.string().default(''),
  email: z.string().email(),
  displayName: z.string(),
  role: roleSchema,
  permissions: z.array(z.string()),
  avatarUrl: z.string().nullable().default(null),
  authenticatedAt: z.string(),
  lastVerifiedAt: z.string(),
  authMethod: z.enum(['GOOGLE', 'EVALUATION', 'PASSWORD']),
});
export type SessionRecord = z.infer<typeof sessionSchema>;

export async function saveSession(store: FileStore, session: SessionRecord): Promise<void> {
  const sealed = await sealJson(SESSION_AAD, session);
  await store.writeText(SESSION_PATH, sealed);
}

export async function loadSession(store: FileStore): Promise<SessionRecord | null> {
  const raw = await store.readText(SESSION_PATH);
  const parsed = await openJson<SessionRecord | null>(SESSION_AAD, raw, null);
  const result = sessionSchema.safeParse(parsed);
  return result.success ? result.data : null;
}

export async function clearSession(store: FileStore): Promise<void> {
  await store.writeText(SESSION_PATH, '');
  await store.writeText(TOKEN_PATH, '');
}

export function sessionToActor(session: SessionRecord): Actor {
  return {
    id: session.userId,
    email: session.email,
    displayName: session.displayName,
    role: session.role,
    permissions: session.permissions,
    avatarUrl: session.avatarUrl ?? null,
  };
}

export function createSession(input: {
  userId: string;
  email: string;
  displayName: string;
  role: Role;
  permissions: string[];
  googleSub?: string;
  avatarUrl?: string | null;
  authMethod: 'GOOGLE' | 'EVALUATION' | 'PASSWORD';
}): SessionRecord {
  const timestamp = nowIso();
  return {
    userId: input.userId,
    googleSub: input.googleSub ?? '',
    email: input.email,
    displayName: input.displayName,
    role: input.role,
    permissions: input.permissions,
    avatarUrl: input.avatarUrl ?? null,
    authenticatedAt: timestamp,
    lastVerifiedAt: timestamp,
    authMethod: input.authMethod,
  };
}
