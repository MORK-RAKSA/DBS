# Security model

This app handles minors' personal data, guardian contacts, addresses and medical-absence notes.
Treat the device, the passphrase and the Drive folder as the security perimeter.

## What is protected, and how

| Asset | Protection |
| --- | --- |
| Local records | AES-256-GCM per record, unique AAD `collection:id`, key from the vault |
| Attachment cache | AES-256-GCM per file, AAD `attachment-cache:<file record id>` |
| Outbox / sync state / conflicts | AES-256-GCM documents under `meta/` |
| Vault metadata | DEK wrapped with PBKDF2-SHA256 (310k iterations) + AES-256-GCM |
| OAuth tokens | Encrypted in the vault-protected `meta/oauth.json` |
| Optional client secret | Encrypted `meta/secrets.json`, never synchronized or committed |
| Drive files | Same encrypted record envelopes; Drive never receives plaintext records |
| Passwords | Never stored. The operator passphrase is only used to derive a KEK |
| Logs | UI errors log messages and component stack only, never record payloads or tokens |

Record metadata (id, collection, revision, updatedAt, deleted flag) is visible in the local and
Drive envelope so the sync engine can compare versions without the key. It contains no student
names, addresses or medical data.

## Vault and passphrase

- Minimum 8 characters; use a long passphrase (a sentence).
- The recovery code is the raw DEK encoded in base64. It is displayed once at setup. Without both
  the passphrase and the recovery code, local data cannot be recovered by the developers.
- Changing the passphrase re-wraps the same DEK, so existing files remain readable.
- Locking clears the in-memory key. Auto-lock defaults to 30 minutes (configurable 1–240).
- On desktop the DEK may be cached in the OS keychain. That trades some at-rest protection for
  convenience on a school-owned machine; use a locked OS account and full-disk encryption.

## Authorization boundary (important)

The permission matrix (`src/types/permissions.ts`) is enforced in the repository for reads and
writes, not only in the UI. `ADMIN` receives every permission; `STAFF` receives explicit grants.

**This does not stop a Google account with direct edit access to the Drive folder.** Such a person
can download, replace or delete ciphertext files without using the app. Because files are encrypted,
they cannot read student data without the vault key, but they can destroy or replay files.

Recommended controls:

1. Use a Google Workspace **Shared Drive** owned by the school, not a personal My Drive.
2. Grant folder access to the smallest possible set of accounts (ideally 1–3 administrators).
3. Do not share individual files or use "anyone with the link".
4. Keep Drive audit logs enabled for the Workspace.
5. Review membership when staff leave, and suspend the app account at the same time.
6. Restrict medical attachments to a folder with narrower membership where Workspace allows it.

A genuinely tamper-proof role boundary requires a trusted server component that mediates every
write and holds its own authorization data. That would not violate the "no traditional database"
constraint if it stored only authorization metadata, but it is infrastructure the school must host
and secure, so it is deliberately not included. See LIMITATIONS.md.

## Google OAuth

- Authorization Code + PKCE (S256); no client secret is compiled into the application.
- Requested scopes: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/drive`.
  The Drive scope is broad because the app must adopt an existing school folder. Review the consent
  screen text with the school; Workspace verification may be required.
- Only Google accounts that match an **active** user record (by `sub` or email) can open the school.
  Unknown accounts are rejected; pending accounts must be approved by an Admin.
- Logout revokes the refresh token where possible and clears the local session. It does not delete
  the vault or local records.
- If a token is revoked remotely, sync fails with an authorization error and the UI asks the user to
  sign in again. Local unsynced changes remain.

## Files

- Allowed: JPG, PNG, WebP, PDF; maximum 25 MB per file. Names are sanitised for storage paths.
- Files are private to the school Drive; the app never creates public links.
- Sick-report attachments are marked `restricted`. Users need `FILE_RESTRICTED_VIEW` (Admins have
  it; Staff do not by default).
- Cached copies are encrypted. Opening a file decrypts it into a short-lived object URL in memory.
  The OS/WebView may write swap or cache data; enable full-disk encryption.

## Audit log

Every repository create/update/delete, login/unlock, export, sync and year-end operation writes an
audit event with actor, action, entity and a short summary. Sensitive medical note bodies are not
copied into audit summaries. The log is encrypted and synchronized like other records, but it is not
append-only against someone who holds the key. Export or archive it periodically if it is needed as
evidence.

## Data minimisation and retention

- Only collect fields the school uses. `restrictedNotes` on sick reports is optional.
- Soft delete (tombstone) is used for records; archived students remain for historical reporting.
- Deleting a local workspace does not delete Drive data. Deleting Drive data does not delete local
  data. Plan retention with the school before erasing either side.
- Backups are full copies of the encrypted workspace. Store them on encrypted media and keep the
  passphrase separate.

## Incident checklist

1. If a device is lost: change the vault passphrase on another device is **not** enough to protect
   the lost copy — the old passphrase still unwraps the local DEK. Revoke the Google account's Drive
   access, suspend the app account, and treat local data as exposed unless full-disk encryption and a
   strong passphrase were used.
2. If a Google account is compromised: remove it from the Shared Drive, suspend the app user, review
   Drive audit logs, and compare record revisions/conflicts for unexpected changes.
3. If a backup is exposed: it is ciphertext, but rotate the passphrase and recovery code by creating
   a new vault (export data, set up a fresh workspace, re-import) if you believe the passphrase was
   also exposed.
4. Preserve the audit log and conflict records before making further changes.
