# Preview data

This revision loads a synthetic dataset once when an administrator next opens
an authenticated workspace. The banner identifies the preview, and Settings →
General → Preview data provides load and remove controls.

The dataset covers kindergarten and Grades 1–12, 26 students and their guardians,
6 teachers, staff, pending sample accounts, subjects, teaching/homeroom
assignments, timetable lessons, recent attendance, examination scores, leave,
sick reports, calendar events, and sample teacher portraits/documents. Existing
school records and curriculum are preserved. Sample accounts have no passwords
and are pending; no working credentials are added.

Every generated record has a `previewBatchId`. An encrypted manifest reserves
its ID before creation, allowing removal even after a partial load. These records
stay local: normal commits, outbox recovery, and Firestore migration exclude them.
Removal soft-deletes only manifest IDs and removes their attachment cache files.
If an existing real record references a sample, cleanup stops and asks for that
link to be removed first. The seed/cleanup regression tests cover preserving an
existing student, reload recovery, and rejecting such dependencies.

After removal, the retained manifest records the `removed` state so automatic
loading does not run again. To load another preview, use the explicit Settings
button. To restore a production-only view, remove the preview data; do not clear
the school database or browser storage.
