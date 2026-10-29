# Backup and disaster recovery

Google Drive is the authoritative cloud copy, but it is not a backup: a mistake or a deletion syncs
to every device. Keep independent encrypted backups.

## Create a backup

**Settings → Backup & recovery → Create encrypted backup**

- Produces `sms-backup-YYYY-MM-DDTHH-MM-SS.smsbackup` (JSON archive).
- Contains the encrypted vault, every encrypted record, the outbox/conflict state and encrypted
  attachment caches. It contains **no plaintext student data**, but it is still confidential: it is a
  complete copy of the workspace.
- The passphrase or recovery code is required to open it after restore. Store it separately from the
  archive.
- Archive paths are validated on restore; nothing outside the workspace can be written.

Recommended cadence: weekly during term, before each academic-year close, and before any bulk
import or device repair. Keep at least three generations on encrypted external media, one off-site.
The app records the last backup time in Settings.

## Restore

1. Install the same app version on the target device.
2. If the app has an existing workspace, sign in and lock it; restoration replaces local files.
3. **Settings → Backup & recovery → Restore from backup**, choose the `.smsbackup`, type `RESTORE`.
4. The app reloads. Unlock with the passphrase or recovery code that protected the archived vault.
5. Open **Cloud sync** and synchronize. Review any conflicts, which are preserved from the archive.
6. Verify counts: students, classes, attendance for a sample date, and the latest academic year.

Restoring an older archive can reintroduce records that were deleted later. Sync will treat them as
changes and may create conflicts — resolve deliberately; never discard conflicts blindly.

## Disaster scenarios

| Scenario | Recovery |
| --- | --- |
| Deleted a student by mistake | Check **Cloud sync → conflicts** only if a concurrent edit existed; otherwise use Drive version history for that record file, or restore a backup into a fresh workspace and re-sync. The app's delete is a tombstone; an Admin can restore from Drive history by replacing the file. |
| Corrupted local cache | Restore the latest backup, or set up a fresh workspace, connect Drive and pull. |
| Lost device | Revoke Drive access, suspend the user, restore a backup or pull from Drive on a new device. |
| Lost passphrase and recovery code | Data cannot be decrypted. Rebuild the workspace from paper/other school records; this is the documented consequence of encryption. |
| Drive folder deleted | Google Workspace admins may recover Shared Drive content within the retention window; otherwise restore the newest local backup and reconnect a new folder. |
| Sync uploaded a bad bulk change | Restore a pre-change backup, or repair records and let sync propagate. Delete conflicts after review. |

## What a backup does not include

- The Google OAuth tokens (reconnect Drive after restore).
- OS keychain entries (unlock with the passphrase once).
- Any data that was never written locally (nothing in this app).
- Google Drive version history (managed by Google).

## Verify a backup

At least once per term, restore the newest archive into a spare/test workspace on a non-production
device and confirm it unlocks and shows the expected counts. A backup that has never been restored
is an assumption, not a backup.
