# School Management System — Don Bosco School Teuk Thla

Offline-first desktop school administration for Cambodia. React + TypeScript + Vite frontend,
and a Tauri 2 shell. School records and attachments are encrypted and stored in the
local workspace database.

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
| Dashboard from real records, charts, filters, local records | Implemented |
| Reports (12) + CSV, Excel, print/PDF with Unicode Khmer | Implemented |
| Admin/Staff roles with granular permission matrix | Implemented |
| Encrypted local backup / restore | Implemented |
| Audit log | Implemented (application-level) |
| Cambodia address dataset (25/203/1,646/14,372) | Implemented, bundled offline |
| Automated tests for business rules and local data persistence | Implemented |
| Tauri Rust shell and installers | Scaffolded; compile requires Rust toolchain |

## Quick start (development)

Requirements: Node.js 20+ (tested on Node 24) and npm. Rust 1.77+ is only needed for the desktop
build.

```bash
npm install
npm run dev          # http://127.0.0.1:1420
npm run typecheck
npm test             # Vitest
npm run build        # production web bundle in dist/
```

First launch shows the setup wizard:

1. school profile (Khmer + English names, principal, contact, address using the Cambodian
   province → district → commune → village cascade);
2. Admin name, email and a local passphrase (minimum 8 characters);
3. academic year start/end dates (the label is generated);
4. the recovery code is shown once — store it offline.

Password sign-in works offline. Existing installations can still use optional Google sign-in for
authentication. Configure a client ID with `VITE_GOOGLE_CLIENT_ID` if needed.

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
    reports/      report builder
    storage/      OPFS / Tauri / memory file stores
  data/cambodia/  versioned administrative dataset (lazy loaded)
  i18n/           km.json (default), en.json
src-tauri/        Tauri 2 shell, Rust storage + keychain commands, icons, capabilities
tests/            Vitest suites
docs/             architecture, security, build, operations
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — original architecture notes
- [docs/SECURITY.md](docs/SECURITY.md) — encryption, permissions boundary, incident notes
- [docs/BACKUP.md](docs/BACKUP.md) — backup, restore, disaster recovery
- [docs/BUILD.md](docs/BUILD.md) — Windows/macOS builds and WebView2
- [docs/TESTING.md](docs/TESTING.md) — what the tests cover and how to extend them
- [docs/ADDRESS_DATA.md](docs/ADDRESS_DATA.md) — dataset provenance and update process
- [docs/KHMER_FONT.md](docs/KHMER_FONT.md) — font licensing and fallbacks

## Data ownership

School records belong to the school. Each installation uses its own encrypted workspace.
Use Settings to download or restore a local encrypted backup. Records and attachments that exist
only in a former cloud workspace are absent from the local database.
