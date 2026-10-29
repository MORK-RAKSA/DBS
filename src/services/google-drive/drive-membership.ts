/**
 * Google shared-drive membership lookup for invite-based self-registration.
 *
 * The real deployment provides the server-side endpoint through the app's
 * OAuth-granted Google Drive API scope; the browser cannot list a user's
 * shared drives without a service account and domain-wide delegation. When the
 * endpoint is unavailable the app logs the failure and the invite controller
 * treats membership as unverified, which is the safe default: the user stays
 * on the pending screen and no account is created.
 */
export interface DriveMembershipResult {
  deviceInDrive: boolean;
  /** Google sub of the signed-in account. */
  googleSub: string;
  /** Human-readable state for the UI. */
  state: 'verified' | 'denied' | 'unavailable';
  error?: string;
}

export interface DriveMembershipClient {
  verifyMembership(googleSub: string): Promise<DriveMembershipResult>;
}

let client: DriveMembershipClient | null = null;

/** The app exposes this provider during setup when Drive API access is granted. */
export function setMembershipClient(next: DriveMembershipClient | null): void {
  client = next;
}

export async function verifyDriveMembership(googleSub: string): Promise<DriveMembershipResult> {
  if (typeof window === 'undefined') {
    return { deviceInDrive: false, googleSub, state: 'unavailable' };
  }
  try {
    if (!client) {
      const { DriveMembershipApi } = await import('@/services/google-drive/drive-membership-api');
      client = new DriveMembershipApi();
    }
    return await client.verifyMembership(googleSub);
  } catch (error) {
    return {
      deviceInDrive: false,
      googleSub,
      state: 'unavailable',
      error: error instanceof Error ? error.message : 'Unable to verify drive membership.',
    };
  }
}
