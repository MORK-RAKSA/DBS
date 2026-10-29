import { fromBase64, randomBytes, sha256Hex, toBase64 } from '@/services/crypto/crypto';
import type { Role } from '@/types/domain';

/**
 * Hashes a password using SHA-256 with a random salt.
 */
export async function hashPassword(
  password: string,
  salt?: string,
): Promise<{ hash: string; salt: string }> {
  const actualSalt = salt || toBase64(randomBytes(16));
  const hash = await sha256Hex(`${actualSalt}:${password.normalize('NFKC')}`);
  return { hash, salt: actualSalt };
}

/**
 * Verifies a plain password against the stored hash and salt.
 */
export async function verifyPassword(
  password: string,
  expectedHash: string,
  salt: string,
): Promise<boolean> {
  if (!expectedHash || !salt || !password) return false;
  const { hash } = await hashPassword(password, salt);
  return hash === expectedHash;
}

export interface InvitePayload {
  userId: string;
  email: string;
  displayName: string;
  role: Role;
  schoolId?: string;
  exp: number;
}

/**
 * Generates an invitation token for a new user, embedding user info if provided.
 */
export function generateInviteToken(payload?: InvitePayload): string {
  if (!payload) {
    const bytes = randomBytes(16);
    return 'inv_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  const json = JSON.stringify(payload);
  const b64 = toBase64(new TextEncoder().encode(json));
  const rand = Array.from(randomBytes(4), (b) => b.toString(16).padStart(2, '0')).join('');
  return `inv_${b64}.${rand}`;
}

/**
 * Parses payload from an invite token if embedded.
 */
export function parseInviteToken(token: string): InvitePayload | null {
  try {
    const clean = token.trim();
    if (!clean.startsWith('inv_')) return null;
    const body = clean.slice(4).split('.')[0];
    if (!body) return null;
    const json = new TextDecoder().decode(fromBase64(body));
    const data = JSON.parse(json);
    if (!data.userId || !data.email || !data.role) return null;
    return data as InvitePayload;
  } catch {
    return null;
  }
}

/**
 * Constructs the invitation URL.
 */
export function buildInviteUrl(token: string, baseOrigin?: string): string {
  let origin = baseOrigin?.trim();
  if (!origin) {
    origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:1420';
  }
  // Remove trailing slashes
  origin = origin.replace(/\/+$/, '');
  return `${origin}/invite?token=${encodeURIComponent(token)}`;
}

/**
 * Prepares an email message and mailto: URL for inviting a new user.
 */
export function buildInviteEmail(options: {
  schoolName: string;
  recipientEmail: string;
  recipientName: string;
  role: string;
  inviteUrl: string;
}): { subject: string; body: string; mailto: string } {
  const subject = `Invitation to join ${options.schoolName}`;
  const body = `Dear ${options.recipientName || 'Colleague'},

You have been invited to join the ${options.schoolName} management system as ${options.role}.

Please click the secure link below to set up your username and password, or sign in directly with your Google account:

${options.inviteUrl}

This invitation link is valid for 7 days. If you did not expect this invitation, please ignore this email.

Best regards,
${options.schoolName} Administration`;

  const mailto = `mailto:${encodeURIComponent(options.recipientEmail)}?subject=${encodeURIComponent(
    subject,
  )}&body=${encodeURIComponent(body)}`;

  return { subject, body, mailto };
}
