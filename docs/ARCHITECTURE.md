# Architecture decision record

Status: accepted for v1.0. Applies to the React/Vite application and the Tauri 2 desktop shell.

## Context

Don Bosco School Teuk Thla needs a desktop system for student records, guardians, staff,
timetables, attendance, sick/leave reports, academic years and reports. Constraints:

- Windows x64/ARM64 and macOS Intel/Apple Silicon;
- Khmer default UI, English switch;
- must work offline for a full school day;
- no traditional database server (no PostgreSQL/MySQL/Mongo/Firebase/Supabase);
- Google Drive is the only cloud business-data store;
- records contain minors' personal data and medical notes.

## Decisions

### 1. File-based local storage, not browser localStorage

Each record is a JSON envelope in an encrypted file under the app data directory (Tauri) or the
Origin Private File System (browser preview). The layout is `records/<collection>/<uuid>.json`,
with `meta/` for vault, outbox, sync state and conflicts, and `cache/files/` for encrypted
attachment copies. `localStorage` is used only for a device id and a pending OAuth purpose flag.

Why: atomic whole-file writes, inspectable recovery, no schema server, and compatibility with
Drive's file semantics. Every write is validated by Zod and by domain rules before it is persisted.

Atomicity: the browser store writes a temporary file then renames it; the Rust store does the same
in `src-tauri/src/storage.rs`, flushes with `sync_all`, and best-effort syncs the directory. A
crash therefore leaves either the old file or the new file, never a truncated JSON document.

### 2. Encryption at the record boundary

A random 256-bit data encryption key (DEK) is created at setup. It is wrapped with a key derived
from the operator passphrase using PBKDF2-SHA256 (310,000 iterations, 16-byte salt) and
AES-256-GCM. The raw DEK is shown once as a recovery code. Each record, attachment cache entry,
outbox journal, conflict list and sync state document is encrypted separately with AES-256-GCM and
a distinct AAD (`collection:id`, `attachment-cache:<id>`, …). Record ids, revisions and timestamps
remain in the envelope so sync can compare versions without decrypting.

Why: the passphrase is never stored, ciphertext is bound to its record identity (a swapped record
fails authentication), and a lost passphrase is recoverable only with the recovery code — which is
why setup forces the operator to record it offline.

On desktop the DEK may additionally be cached in the OS credential store (Keychain / Credential
Manager) so the same device reopens without a passphrase. Signing out of the app does not delete
the local vault; **Lock** clears the in-memory key.

### 3. Google Drive holds authoritative cloud files

Each record is uploaded as an individual encrypted file (`entities/<collection>/<id>.json`) in a
structured folder tree. There is no monolithic school JSON. Stable Drive file IDs are mapped by
name per folder and cached in sync state. The folder tree includes empty organisational folders
(`parents`, `grades`, `vacations`, `sync/events`, `backups`, …) for human discoverability, while the
sync engine uses `entities/*`.

Why: one record per file limits write amplification and lets two devices edit different students
without touching the same Drive file. Drive still has no transactions, no cross-file atomicity and
no server-side conflict detection; see [LIMITATIONS.md](LIMITATIONS.md).

Personal My Drive and Workspace Shared Drives are both supported. Shared Drives require
`supportsAllDrives=true`, `includeItemsFromAllDrives=true` and a `driveId`, and files are owned by
the organisation rather than the user. The client takes the drive type and shared drive id from the
school profile.

### 4. OAuth 2.0 with PKCE, no bundled secret

Desktop/browser sign-in uses the authorization-code flow with S256 PKCE in a popup (or same-window
fallback), then exchanges the code at Google's token endpoint. Scopes: `openid email profile` and
`https://www.googleapis.com/auth/drive`. Tokens are encrypted with the vault key; the refresh token
is used to renew access. No client secret is compiled into the app. An operator may store a
client secret in the encrypted secrets file for OAuth clients that require one, but it is never
committed.

An account is not authorised merely by having a Google login: the Google `sub`/email must match an
active user record approved by an Admin.

### 5. Two roles with a granular permission catalogue

`ADMIN` and `STAFF` only. Admins have every permission. Staff receive explicit grants from a
catalogue (students, guardians, teachers, staff, academics, attendance, years/reports, files,
system). Permissions are checked in the repository layer on reads and writes as well as in
navigation and buttons, so hiding a button is not the control.

This is an application boundary, not a security boundary against Drive access. Anyone with edit
rights to the Drive folder can bypass the app. Mitigation options are in
[SECURITY.md](SECURITY.md); an optional trusted authorization service is discussed there but is
not part of this build.

### 6. Offline-first with a durable outbox and three-way merge

Writes commit locally first, then enqueue an operation in an encrypted outbox keyed by a UUID
operation id. A record carries `revision` and `syncedRevision`; a record is dirty while
`revision > syncedRevision`. On boot the outbox is rebuilt from dirty records if the journal was
lost, so a crash cannot silently drop a pending write. Sync pushes operations, then lists and pulls
remote changes since the last checkpoint. When both sides changed a record, the client performs a
field-level three-way merge using the last synced base. Different fields merge silently;
overlapping fields (including delete vs edit) create a conflict record that preserves both values
until an authorised user resolves it. There is no last-write-wins policy for records.

### 7. Time and calendar rules

Cambodia is UTC+7. Calendar dates are stored as `YYYY-MM-DD` strings and "today" is computed in
`Asia/Phnom_Penh`, never by slicing a UTC timestamp. Whether a date expects attendance is derived
from the Admin-configured school week plus calendar events (holidays, vacations, closures, make-up
days), not from "all weekdays". Attendance percentages use recorded expected sessions, and holiday
closures are excluded.

### 8. Localization and fonts

i18next with `km.json` as default and `en.json`; Zod's error map localizes validation messages.
Khmer text uses a font stack headed by Khmer OS Battambang, with Noto Sans Khmer / Battambang /
system Khmer fallbacks. No font binary is shipped in this repository (licensing and size); see
[KHMER_FONT.md](KHMER_FONT.md).

## Data flow

```text
form → Zod + domain rules → repository.commit
     → encrypt record → atomic local write → update index → enqueue outbox op
     → (online) sync engine → Drive file (conditional update)
     → (remote change) pull → decrypt → three-way merge → conflict or new revision
```

## Consequences

- Strong offline behaviour and no vendor lock-in beyond Google Drive.
- Local encryption protects data at rest, but a compromised unlocked device is exposed.
- Drive folder ACLs are the only cloud-side access control; see limitations.
- Reporting runs on decrypted local records, so reports work offline but reflect this device's last
  sync.
- Attachment previews are cached encrypted and decrypted in memory when opened.
