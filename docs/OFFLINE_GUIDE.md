# Offline operation guide

The application is designed for a school day without internet. Everything below works offline
after the first setup and an initial sign-in:

- unlock an existing workspace with the local passphrase (or OS keychain on desktop);
- view all locally synchronized students, guardians, staff, classes, subjects, timetables,
  calendar, attendance, sick reports, leave requests and academic years;
- create and edit records, enrol students, transfer classes, mark attendance, record sick/leave;
- attach photos and documents (queued for Drive);
- run reports and exports from local data;
- dashboard with a visible "cached data" notice when offline.

## What needs a connection

| Action | Offline behaviour |
| --- | --- |
| First-time setup | Works, but creates a local-only workspace until Drive is connected |
| First Google sign-in for a new device | Requires internet; an offline account can only be created from an existing workspace |
| Approving a new Google user | Requires internet to verify the Google account |
| Pulling other devices' changes | Waits until online |
| Uploading files | Cached encrypted; uploaded later by the outbox |
| Deleting a Drive file | Queued as a tombstone; local record is hidden immediately |

## Day-to-day routine

1. Open the app and unlock. If the header says **Offline**, work normally.
2. Record attendance for each class. "Saved on this device" is the success message; it does not mean
   Drive has the data yet.
3. Before closing, reconnect if possible and wait for **Synced** (or check Cloud sync → last
   successful sync). Pending operations are safe even if you close without syncing.
4. Do not sign out of a shared computer at the end of the day unless the next user should not see
   the records; use **Lock** instead, which keeps data but clears the key.

## Offline authorization caveat

The app trusts its local user database and session while offline. If an Admin suspends an account or
changes permissions on another device, the change applies to this device at the next successful
sync. This is documented in SECURITY.md; plan staff departures with a connection available.

## If the passphrase is lost

Use the recovery code shown at setup. If both are lost, the encrypted local records cannot be
recovered. A Drive copy is also encrypted with the same key and will not help. This is intentional.

## If the app or device fails

- Local data lives in the app data directory (Tauri) or OPFS (browser preview). Reinstalling the app
  may keep or remove it depending on the platform installer; create backups.
- Restore an encrypted backup on the repaired/replacement device, or connect Drive from a fresh
  workspace and pull, then unlock with the same passphrase/recovery code.
- After restore, run **Cloud sync** once and review conflicts.

## Slow or metered connections

- Sync runs every 120 seconds by default; change it in Settings (30–3600 seconds) or turn automatic
  sync off and use **Sync now**.
- Partial failures are retried with backoff; large photo uploads can take time.
- Reports and exports never need the network.

## Health checks

- Header indicator: Synced / Offline / Pending / Syncing / Failed / Conflict.
- Cloud sync page: pending operations, last push/pull, last error, per-operation retry.
- Dashboard: last successful sync timestamp and cached-data notice.
- Settings → Backup: local storage usage and last backup time.
