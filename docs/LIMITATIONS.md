# Limitations and trade-offs

This file exists so nobody promises a school something this architecture cannot guarantee. Each
item states the limitation, why it follows from the requirements, and the safest mitigation in
this build.

## Cannot be guaranteed with Google Drive as the only cloud store

1. **Distributed transactions.** Drive has no multi-file transaction. A sync can upload half of a
   batch before a network failure. Mitigation: each record/operation is independent and idempotent,
   local writes are durable before upload, and the outbox retries. A partially applied year-end run
   is diagnosable because decisions are persisted before enrollments change and re-application is
   idempotent per student. There is no all-or-nothing rollback across devices.
2. **Real-time collaboration.** Two devices can edit the same student at the same time. The app
   merges non-overlapping fields and flags overlaps, but the other device only learns about the
   change on its next sync. There is no live presence, locking or server arbitration.
3. **Authoritative authorization.** Google Drive ACLs are not a school role system. A Google account
   with direct edit access to the folder can change or read files outside this application. The
   Admin/Staff permission matrix is enforced inside the app, not by Google. Mitigation: restrict the
   Drive folder to the smallest set of Google accounts, use a Workspace Shared Drive with audited
   membership, and review access regularly. A tamper-proof boundary would need a trusted server-side
   authorization service; that would be an additional component (not a second business-data store)
   and is not implemented here.
4. **Tamper evidence.** Encrypted records are authenticated, so ciphertext cannot be altered without
   detection, but someone who can replace both a record and the app's local state (or who has the
   passphrase) can produce a validly encrypted change. Audit events are ordinary encrypted records;
   they are not an append-only, externally witnessed log. Treat the audit trail as operational
   evidence, not court-grade proof.
5. **Quotas, rate limits and latency.** Drive enforces per-user and per-project quotas, returns 403
   rate-limit errors and 5xx failures. The client retries with exponential backoff and honours
   `Retry-After`, but sync can be delayed. Large attachment uploads are resumed only at file
   granularity; there is no chunked resumable upload protocol in this build.
6. **Conflict detection is client-side.** Revision checks narrow races but two clients can still
   upload near-simultaneously. The merge uses the last synced base; if both clients uploaded before
   either pulled, a later pull-then-merge resolves it, but a field changed identically on both
   sides is indistinguishable from a single change.
7. **Offline authorization is cached.** A suspended account can unlock and use the local workspace
   until connectivity returns; revocation is applied on the next successful sync. Offline access is
   gated by the local vault passphrase and the stored session, both local trust.
8. **Shared Drives differ from My Drive.** Ownership belongs to the organisation, membership is
   managed by Google Workspace admins, and some operations (permanent delete, certain permission
   changes) are restricted. The client supports both modes, but the school must choose and document
   one; moving a folder between them later is an administrative migration.
9. **No server-side validation.** Any client can construct valid-looking encrypted records if it
   has the key. There is no schema authority on the server.
10. **Drive is not a backup.** Sync propagates mistakes (including deletions) to every device.
    Encrypted local backups ([BACKUP.md](BACKUP.md)) or Drive version history are required for
    recovery.

## Current implementation limits (verified in this repository)

- **Google OAuth/Drive has not been exercised against live Google credentials** in this build
  environment. The PKCE flow, Drive client, retries, Shared Drive parameters and token refresh are
  implemented and unit-tested against a simulated drive, but a real OAuth client must be created and
  the end-to-end flow verified by the school's admin (see GOOGLE_DRIVE_SETUP.md).
- **The Tauri shell has not been compiled here** because no Rust toolchain was available in the
  build environment. Frontend code, configuration, capabilities and Rust sources are complete; the
  first `npm run tauri build` must be run on a machine with Rust and platform prerequisites.
- **PDF export** opens a print-ready document and uses the system print dialog ("Save as PDF")
  rather than embedding a PDF library. This preserves Khmer shaping and avoids another dependency;
  it requires a user action and a print dialog.
- **Excel export** writes Unicode Khmer with SheetJS Community Edition. Cell fonts cannot be set by
  that edition, so the workbook uses the reader's default font; install Khmer OS Battambang for best
  display. CSV is UTF-8 with BOM. Printed output uses the Khmer font stack.
- **Google Drive scope is broad** (`auth/drive`). A narrower `drive.file` scope would only see files
  this app created and would break adopting an existing school folder. Review this in the OAuth
  consent screen; a Workspace admin may require verification.
- **No chunked resumable upload, no Drive change-feed webhooks.** Incremental pull uses the Drive
  files list with `modifiedTime` checkpoints, not push notifications. Polling interval is
  configurable (default 120 s).
- **Reports cap the on-screen preview at 200 rows** (exports contain all rows).
- **Demo/evaluation mode** exists when no OAuth client id is configured. It uses a simulated Drive
  and local evaluation sign-in. It is clearly labelled and must not be used for real records; it is
  not authentication.
- **Font binaries are not bundled.** The UI requests Khmer OS Battambang and falls back to Noto Sans
  Khmer / Battambang / system fonts. See KHMER_FONT.md before shipping a font file.
- **Single school per workspace.** Multiple schools would require separate workspaces/folders; the
  model has one school profile per local vault.
