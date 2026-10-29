# School Management System — Don Bosco School Teuk Thla

Offline-first desktop school administration for Cambodia. React + TypeScript + Vite frontend,
Tauri 2 shell, AES-256-GCM encrypted local files, and Google Drive as the authoritative cloud
file store. No SQL/NoSQL database server is used.

Khmer is the default interface language; English is available from the header or Settings.

![Application icon](src-tauri/icons/128x128.png)

## What works today

| Area | Status |
| --- | --- |
| Encrypted local workspace (vault, atomic writes, recovery code) | Implemented |
| Students, guardians, enrolment history, documents, photos | Implemented |
| Teachers, staff, subjects, classes A–Z, grades 1–12 | Implemented |
| Teaching and homeroom assignments with overlap validation | Implemented |
| Weekly timetable with teacher/room/class conflict checks | Implemented |
| Attendance with required reasons, corrections, class register | Implemented |
| Sick reports and student leave with attendance integration | Implemented |
| School calendar, holidays, vacations, make-up days | Implemented |
| Academic years created from start/end dates, terms | Implemented |
| Year-end promotion, repeating, graduation, transfers | Implemented |
| Dashboard from real records, charts, filters, cached-data notice | Implemented |
| Reports (12) + CSV, Excel, print/PDF with Unicode Khmer | Implemented |
| Admin/Staff roles with granular permission matrix | Implemented |
| Offline outbox, three-way merge, conflict resolution UI | Implemented |
| Google Drive API v3 client (My Drive + Shared Drives) | Implemented, needs OAuth credentials |
| Encrypted local backup / restore | Implemented |
| Audit log | Implemented (application-level) |
| Cambodia address dataset (25/203/1,646/14,372) | Implemented, bundled offline |
| Automated tests (business rules, offline queue, merge, multi-device) | Implemented (26 tests) |
| Tauri Rust shell and installers | Scaffolded; compile requires Rust toolchain |

Known limitations and the reasoning behind them are listed in
[docs/LIMITATIONS.md](docs/LIMITATIONS.md). Read that before promising anything to a school.

## Quick start (development)

Requirements: Node.js 20+ (tested on Node 24) and npm. Rust 1.77+ is only needed for the desktop
build.

```bash
npm install
npm run dev          # http://127.0.0.1:1420
npm run typecheck
npm test             # Vitest, 26 tests
npm run build        # production web bundle in dist/
```

First launch shows the setup wizard:

1. school profile (Khmer + English names, principal, contact, address using the Cambodian
   province → district → commune → village cascade);
2. Admin name, Google email and a local passphrase (minimum 8 characters);
3. academic year start/end dates (the label is generated);
4. the recovery code is shown once — store it offline.

The app is usable immediately after setup, without Google. Google Drive is connected later in
**Settings → Google Drive** or **Cloud sync**.

No Google credentials are included. See [docs/GOOGLE_DRIVE_SETUP.md](docs/GOOGLE_DRIVE_SETUP.md).

## UI styling

The interface uses Tailwind CSS v4 through `@tailwindcss/vite`. Put layout,
spacing, responsive behavior, and state styles in component `className` utilities.
`src/styles/globals.css` defines the shared theme tokens, dark palette, Khmer
text rules, print styles, and reusable effects registered with `@utility`.
The desktop shell uses the same Tailwind styles as the browser application.

## Desktop build

```bash
npm install
npm run tauri dev
npm run tauri build
```

Build prerequisites, Windows WebView2 handling, per-architecture targets (x64/ARM64, Intel/Apple
Silicon) and signing notes are in [docs/BUILD.md](docs/BUILD.md).

## Repository layout

```text
src/
  app/            boot phases, router, guards, setup wizard, error boundary
  components/     ui primitives, layout, tables, forms, file upload
  modules/        one folder per feature (students, attendance, year-end, …)
  services/
    auth/         OAuth PKCE, sessions, onboarding, starter data
    backup.ts     encrypted local archive
    crypto/       AES-256-GCM primitives + vault
    db/           repository, validation rules, database, audit
    exports/      CSV / XLSX / print
    files/        attachment validation and caching
    google-drive/ Drive API v3 client, simulated drive, retry policy
    reports/      report builder
    storage/      OPFS / Tauri / memory file stores
    sync/         outbox, merge, engine
  data/cambodia/  versioned administrative dataset (lazy loaded)
  i18n/           km.json (default), en.json
src-tauri/        Tauri 2 shell, Rust storage + keychain commands, icons, capabilities
tests/            Vitest suites
docs/             architecture, security, sync, build, operations
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — decisions, data flow, Drive layout
- [docs/LIMITATIONS.md](docs/LIMITATIONS.md) — what cannot be guaranteed with Drive-only storage
- [docs/SECURITY.md](docs/SECURITY.md) — encryption, permissions boundary, incident notes
- [docs/SYNC_AND_CONFLICTS.md](docs/SYNC_AND_CONFLICTS.md) — offline queue, merge, conflict handling
- [docs/GOOGLE_DRIVE_SETUP.md](docs/GOOGLE_DRIVE_SETUP.md) — OAuth client, scopes, Shared Drives
- [docs/OFFLINE_GUIDE.md](docs/OFFLINE_GUIDE.md) — day-to-day offline operation
- [docs/BACKUP.md](docs/BACKUP.md) — backup, restore, disaster recovery
- [docs/BUILD.md](docs/BUILD.md) — Windows/macOS builds and WebView2
- [docs/TESTING.md](docs/TESTING.md) — what the tests cover and how to extend them
- [docs/ADDRESS_DATA.md](docs/ADDRESS_DATA.md) — dataset provenance and update process
- [docs/KHMER_FONT.md](docs/KHMER_FONT.md) — font licensing and fallbacks
- [docs/STATUS.md](docs/STATUS.md) — implemented / partial / planned, verified vs untested

## Data ownership

School records belong to the school. The local workspace is an encrypted working copy; Google
Drive holds the authoritative encrypted files. There is no vendor backend and no telemetry.
Deleting the app does not delete Google Drive data; restoring requires either the local backup or a
Drive copy plus the passphrase/recovery code.
