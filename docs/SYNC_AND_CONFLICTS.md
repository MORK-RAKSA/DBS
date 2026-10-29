# Synchronization and conflict resolution

## States shown in the app

| State | Meaning |
| --- | --- |
| Synced | Last sync succeeded and no operation is pending |
| Offline | No network. Local changes are still saved |
| Pending | Local operations are waiting to upload |
| Syncing | Push/pull in progress |
| Failed | Last attempt failed; retry is scheduled or manual |
| Conflict | At least one record needs human resolution |

The header indicator and **Cloud sync** page show the last successful sync time, pending count,
conflicts and last error. Nothing is reported as synchronized until Drive confirms the upload and
the engine records the confirmed revision.

## Local-first write path

1. A form validates input (Zod + domain rules).
2. The repository encrypts the record and writes it atomically.
3. The record's `revision` increases; `syncedRevision` stays behind, marking it dirty.
4. An outbox operation (`UPSERT` or `DELETE`) is appended with a fresh operation id.
5. The UI reports "Saved on this device" — never "synced".
6. The sync engine runs on demand, on reconnect and every configured interval.

The outbox is an encrypted ordered journal. On boot, dirty records (`revision > syncedRevision`)
are re-enqueued if the journal is missing, so a crash between the record write and the journal write
cannot lose the pending change. Replaying the same operation id is a no-op.

## Push

For each operation the engine:

1. locates the remote file by name in `entities/<collection>/`;
2. downloads its current revision when needed;
3. if the remote revision differs from the operation's base, performs the merge (below);
4. otherwise uploads the encrypted envelope with a conditional update where supported;
5. marks the local `syncedRevision` and removes the operation from the outbox.

Failed attempts are marked `FAILED` with exponential backoff (2 s doubling, capped at 15 minutes).
401/authorization errors stop the batch and surface "sign in again" rather than retrying every
record. 403 rate limits and 5xx errors are retryable. Two operations for the same record collapse so
only the latest state uploads.

## Pull

The engine lists files changed since the checkpoint (`modifiedTime`), downloads unknown or newer
envelopes, decrypts them, and applies them. A remote record with a revision at or below the local
synced revision is ignored. Pulled records are written locally without enqueueing an outbox
operation.

## Three-way merge

`src/services/sync/merge.ts` compares local, remote and the last synced base:

- only one side changed a field → take that value (safe independent merge);
- both sides changed a field to the same value → take it, no conflict;
- both sides changed a field differently → **conflict**, both values preserved;
- one side deleted, the other edited → **conflict**.

There is no last-write-wins rule for school records. Deleted records are tombstones
(`deleted: true`, `deletedAt`), so deletion is itself a field that can conflict.

When a conflict exists, the local record is left unchanged and an encrypted conflict document is
stored with the field names, display values, and both encrypted payloads. Nothing is discarded.

## Resolving a conflict

Open **Cloud sync → Record conflicts**. For each changed field choose:

- **Keep this device** — use the local value for that field;
- **Keep other device** — use the remote value for that field;
- **Choose per field** — mix choices, then apply.

Resolution writes a new revision with the selected values, records who resolved it (audit), and
schedules a push. "Keep this device" for every field is equivalent to local resolution; "keep other"
to remote resolution. Resolve conflicts promptly: while one exists, that record keeps being reported
as conflicted on every sync.

## Multi-device expectations

- Two devices editing **different students** never conflict.
- Two devices editing **different fields** of the same student merge automatically.
- Two devices editing the **same field** produce a conflict for an authorised user.
- Devices must sync before closing for the day to keep dashboards current.
- Clock skew affects timestamps and conflict metadata but not field-level merge decisions; the
  record revision is the authority.

## Recovering from an interrupted sync

- Local operations remain in the outbox until confirmed; restarting resumes them.
- A `FAILED` operation can be retried from Cloud sync; discarding it keeps the local record but stops
  retrying its upload (the record is then re-enqueued by the dirty-record check on next boot).
- If Drive contains a partially uploaded record, the next push replaces that record file; records are
  whole-file units.
- Year-end: decisions are persisted before enrollments change and new enrollments are skipped if one
  already exists for that student/year, so re-running after an interruption does not duplicate
  enrollments. A second APPLIED run for the same academic year is refused.

## What sync does not do

It does not provide real-time collaboration, locking, cross-record transactions, or protection from
an account with direct Drive access. See LIMITATIONS.md.
