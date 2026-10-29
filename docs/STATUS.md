# Implementation status

Verified in this workspace on the final build:

- `npx tsc -p tsconfig.app.json --noEmit` — clean.
- `npm run build` (tsc project build + Vite production bundle) — succeeded.
- `npx vitest run` — 26 tests passed (business rules, offline queue, merge, multi-device sync,
  Cambodian address dataset).

## Implemented and exercised locally

- First-run setup: school profile with Cambodian address, Admin account, passphrase vault, recovery
  code, academic year from dates, starter subjects and periods.
- Lock/unlock (passphrase and recovery code), auto-lock timer, local session persistence.
- Encrypted records, encrypted attachments, encrypted outbox/conflicts, encrypted OAuth token file.
- Students (identity, enrollment, guardians, documents, photos, archive/restore/transfer/graduate),
  guardians with sibling sharing, teachers, staff, subjects, classes A–Z, grades 1–12.
- Teaching and homeroom assignments with overlap checks; timetable with class/teacher/room and
  school-day validation.
- Attendance (PRESENT/ABSENT/SICK/LATE/EXCUSED_LEAVE, required reasons, duplicate prevention,
  correction, class register, bulk present), holiday blocking, expected-school-day calculations.
- Sick reports with approval and attendance integration; leave requests with approval, history and
  attendance integration.
- School calendar/vacations UI, upcoming lists, make-up days.
- Academic years with date pickers, generated labels, terms; year-end promotion/repeat/graduate/
  transfer/withdraw with duplicate-run protection and history.
- Dashboard from real local data with filters, charts, attendance breakdown, holidays, pending sync,
  cached-data notice, skeleton/empty states.
- 12 reports with filters and CSV/XLSX/print exports (Unicode Khmer), restricted-medical flag.
- Admin/Staff users, approval/suspension, granular permission matrix enforced in the repository.
- Offline outbox with restart recovery, retries/backoff, three-way merge, conflict UI with per-field
  resolution, sync status page.
- Encrypted backup/restore with path validation and typed confirmation.
- Audit log page and audit writes for mutations, exports, sync, permissions, year-end, backup.
- Khmer (default) / English UI, localized validation, dark/light/system theme, responsive layout.
- 25 provinces / 203 districts / 1,646 communes / 14,372 villages bundled offline with cascade and
  historical snapshots.

## Implemented but not verified end-to-end here

- **Google OAuth and live Drive**: PKCE flow, token refresh/revoke, Drive v3 client (My Drive and
  Shared Drives), retries and the sync engine exist and are exercised against a simulated drive
  (`LocalDriveClient`). No real Google client/account was available in this environment. Complete the
  checklist in GOOGLE_DRIVE_SETUP.md.
- **Tauri desktop build**: Rust storage/keychain commands, atomic writes, capabilities, icons and
  bundle configuration are complete. No Rust toolchain was available, so `npm run tauri build` has
  not been run. This is the first thing to verify on a build machine.
- **PDF**: uses the system print dialog ("Save as PDF"), not an embedded PDF engine. Khmer shaping is
  preserved by the browser. Excel cell fonts cannot be set by SheetJS CE; Khmer text is Unicode.

## Partial / deliberate gaps

- **Desktop Google sign-in** needs a loopback OAuth bridge (system browser + local listener). The
  current flow targets the browser workspace; see GOOGLE_DRIVE_SETUP.md and LIMITATIONS.md.
- **No server-side authorization.** Roles are application-level; direct Drive access bypasses them.
- **No real-time collaboration**; sync is polling-based with client-side conflict detection.
- **No chunked resumable upload**; uploads retry whole files.
- **Single school per workspace.**
- **Font files are not bundled** (licensing); install Khmer OS Battambang or use the fallback stack.
- **Demo data loader** exists (`loadDemoData`) and is exposed in Settings for an empty student list;
  all records are prefixed DEMO/SYNTHETIC and must never be used for real students.

## Planned / recommended next steps

1. Build and test the Tauri installers on Windows x64/ARM64 and macOS Intel/Apple Silicon; fix any
   Rust compile issues; sign the installers.
2. Implement and test the desktop loopback OAuth bridge with a real Google client.
3. Add a Google Drive end-to-end test workspace (two devices, real folder, revocation, rate-limit
   simulation) before a real deployment.
4. Confirm the address dataset against the latest official administrative list and document the
   version in use.
5. Decide on an optional minimal authorization service if the school requires a tamper-proof Staff
   boundary (see SECURITY.md).
6. Add screenshot/visual regression checks for Khmer layout if desired.
