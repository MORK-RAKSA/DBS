# Testing

```bash
npm test            # run once
npm run test:watch  # watch mode
npm run typecheck
npm run build
```

Vitest + jsdom. Tests use an in-memory file store, so they exercise the real vault, encryption,
repository, rules, outbox, sync engine and merge code — not mocks. Every test creates a synthetic
school; no real student data is used.

## Covered (26 tests)

`tests/business.test.ts`

- setup creates school, current academic year, Admin account, subjects and periods;
- overlapping academic years rejected, following year accepted;
- duplicate student code/identity detection and revision metadata;
- duplicate class letters and A–Z label validation, same letter in another grade allowed;
- one active enrollment per student/year;
- attendance reason requirement, duplicate prevention;
- holiday closure blocks attendance; expected-school-day and school-day counting;
- sick report writes SICK attendance only on school days (weekend skipped);
- approved leave writes EXCUSED_LEAVE attendance;
- permissions enforced in the repository (Staff cannot create students);
- Staff without permissions rejected; last active Admin protected;
- teaching-assignment overlap and timetable double-booking/weekend rejected;
- year-end promotion creates next-year enrollment once, closes the year, refuses a second run;
- Grade 12 graduation without a new enrollment;
- full Cambodia dataset counts and dependent-dropdown cascade clearing.

`tests/sync.test.ts`

- three-way merge: different fields merge, same field conflicts, delete-vs-edit conflicts,
  per-field resolution;
- offline create is durable, queued, pushes to the simulated Drive, and Drive content is ciphertext;
- restart reopens records and rebuilds pending operations;
- failed operation retry keeps the local record and later uploads it;
- repeated sync is idempotent (no duplicate Drive files);
- multi-device: different-field edits merge automatically; same-field edits create a conflict that
  keeps both values.

## Deliberately not automated here

- Live Google OAuth/Drive: requires a real client and account. Use the checklist in
  GOOGLE_DRIVE_SETUP.md.
- Tauri native storage/keychain: requires a Rust build. The TypeScript adapter and Rust commands are
  written to a plain contract; add an integration test once the shell compiles.
- Visual/Khmer rendering: checked manually in the browser and print preview. Automated screenshot
  regression is not set up.
- Browser OPFS edge cases (quota exhausted, storage eviction): hard to simulate reliably in jsdom.

## Adding tests

- Import `createTestWorkspace` from `tests/helpers.ts`; it creates a vault, school, year and Admin.
- Use the repository (`db.repos.*`) rather than writing files directly, so validation runs.
- For sync, pass a `LocalDriveClient` (optionally with latency) to `SyncEngine`.
- For multi-device flows, back up device A and restore into a second memory store as the tests do;
  the shared simulated drive is the remote.
- Do not weaken production validation to make a test pass; fix the rule or the test expectation.

## Manual smoke checklist (release)

1. Fresh setup with Khmer address cascade, recovery code shown once.
2. Lock/unlock with passphrase and with recovery code.
3. Create a student, guardian link, photo, document; preview offline.
4. Create classes, set homeroom, build a timetable; try a conflicting lesson.
5. Mark attendance with ABSENT/SICK/EXCUSED and reasons; correct a record.
6. Approve a sick report and a leave request; verify attendance days exclude holidays.
7. Add a holiday and verify attendance is blocked; add a make-up day and verify it is allowed.
8. Create next academic year, run year-end promotion and graduation; verify history.
9. Switch Khmer/English everywhere; check reports and print preview for Khmer shaping.
10. Staff account with limited permissions: navigation and direct actions are blocked.
11. Go offline, edit, close, reopen, reconnect, sync; check pending/conflict states.
12. Two devices edit the same student; verify merge and conflict resolution.
13. Backup, wipe, restore, unlock, sync.
