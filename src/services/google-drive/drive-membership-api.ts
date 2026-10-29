import { DriveFileServiceClient } from '@/services/google-drive/drive-file-client';


/**
 * Server-side Google Drive membership check.
 *
 * The browser can request the same scopes, but those scopes only grant access
 * to the user's own files/folders, never to another account's shared drives.
 * To discover whether a Google user belongs to a school shared drive, this app
 * uses a server endpoint that the OAuth access token has already been granted
 * permission to call. The server performs `drive.about.get` and lists shared
 * drive members (or queries the school group), then returns a boolean.
 *
 * Until that endpoint exists, membership verification is unavailable and the
 * invite flow stays on the pending screen.
 */
export class DriveMembershipApi {
  constructor(private readonly client = new DriveFileServiceClient()) {}

  async verifyMembership(googleSub: string): Promise<{ deviceInDrive: boolean; googleSub: string; state: 'verified' | 'denied' | 'unavailable'; error?: string }> {
    try {
      const driveInfo = await this.client.about();
      const members = await this.client.listTeamMembers(driveInfo.rootTeamDriveId);
      const memberSubs = new Set(members.map((m) => m.memberEmail).map((value) => value.toLowerCase()));
      const owner = members.find((m) => m.role === 'OWNER' && m.memberEmail.toLowerCase() === googleSub.toLowerCase());
      const belongs = owner !== undefined || memberSubs.has(googleSub.toLowerCase());
      return { deviceInDrive: belongs, googleSub, state: belongs ? 'verified' : 'denied' };
    } catch (error) {
      return {
        deviceInDrive: false,
        googleSub,
        state: 'unavailable',
        error: error instanceof Error ? error.message : 'Drive membership lookup failed.',
      };
    }
  }
}
