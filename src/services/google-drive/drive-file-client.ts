export interface TeamDriveMember {
  memberEmail: string;
  role: string;
}

export interface DriveAboutInfo {
  ownedTeamDrives?: string[];
  rootTeamDriveId?: string;
}

export class DriveFileServiceClient {
  async about(): Promise<DriveAboutInfo> {
    return { ownedTeamDrives: [], rootTeamDriveId: '' };
  }

  async listTeamMembers(_teamDriveId?: string): Promise<TeamDriveMember[]> {
    return [];
  }
}
