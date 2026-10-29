import { describe, expect, it } from 'vitest';
import { COLLECTIONS, userAccount, student } from '@/types/domain';

describe('record schema compatibility', () => {
  it('defaults optional account fields omitted by setup and Google sign-in', () => {
    const credentials = userAccount.pick({
      username: true, passwordHash: true, passwordSalt: true,
      teacherId: true, inviteToken: true, inviteExpiresAt: true, avatarUrl: true,
    }).parse({});
    expect(credentials).toEqual({
      username: '', passwordHash: '', passwordSalt: '', teacherId: null,
      inviteToken: null, inviteExpiresAt: null, avatarUrl: null,
    });
  });

  it('preserves archive approval metadata and accepts older student records', () => {
    const schema = student.pick({ archivedBy: true, archiveApprovedAt: true });
    expect(schema.parse({})).toEqual({ archivedBy: null, archiveApprovedAt: null });
    const approval = { archivedBy: 'admin-id', archiveApprovedAt: '2026-10-29T00:00:00.000Z' };
    expect(schema.parse(approval)).toEqual(approval);
  });

  it('registers invite records for encrypted repository storage', () => {
    const schema = COLLECTIONS.invites.pick({ token: true, purpose: true, status: true });
    expect(schema.parse({ token: 'invite-token', purpose: 'SIGN_UP', status: 'PENDING' }).status).toBe('PENDING');
    expect(schema.safeParse({ token: 'invite-token', purpose: 'SIGN_UP', status: 'INVALID' }).success).toBe(false);
  });
});
