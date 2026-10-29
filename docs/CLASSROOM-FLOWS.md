# Classroom and notification flows

- Guardian information is managed inside a student's record. Existing guardian records and sibling links remain intact; old guardian URLs redirect to Students.
- Internal grade `0` displays as Kindergarten / ថ្នាក់មត្តេយ្យ.
- Attendance opens as details. Choose a date, grade, class and session, then use **Mark / edit attendance**. History uses those exact filters. Existing attendance requires update permission; new attendance requires create permission.
- Schedules display session names and time ranges. Configure school sessions in timetable configuration and optionally select a default attendance session when editing a class.
- In a lesson editor, **Lesson ends after** selects the last consecutive teaching period. A block can cover two or more hours, and every covered period participates in teacher, class and room conflict checks. Blocks stop at breaks or gaps.
- Subject colors stay consistent across timetable views.
- The calendar shows Gregorian and Khmer lunar dates. School weekdays, configured closures and make-up days determine off-day labels. Select a class to include class/grade-specific closures; national holidays are configured as calendar events.
- Under Grades, Schedules or Homeroom assignments, open **Class terms & semesters**. The currently assigned homeroom teacher or an admin can edit the class's named periods and dates. Monthly scores keep their month label; other assessment types select configured terms/semesters. A period containing saved scores cannot be removed.
- Student ranks use saved scores within the selected class, subject and assessment. Ties share a rank (1, 1, 3); missing scores are unranked. English ranks 1–5 display ordinals, followed by plain numbers.
- School-wide results and full-school exports are admin-only. Staff reports require a class; teachers can report on assigned classes.

Khmer lunar conversion uses [momentkh](https://github.com/ThyrithSor/momentkh). The regression reference for 28 September 2026 matches the [Ministry of Information notice](https://www.information.gov.kh/articles/202979).

## Notifications

Use the header bell to open Inbox, Unread, Sent and Cleared history. A teacher or staff member can send a titled message to school admins. Admins can address all active users, a role group (Admin, Staff or Teacher), or one active user. Pending/inactive accounts are excluded.

Each recipient receives an encrypted `notifications` record containing the message and independent `readAt`/`clearedAt` timestamps. Opening a message marks it read; marking unread clears `readAt`. Clear inbox changes `clearedAt` and retains all messages; Cleared history can restore them. Message text and recipients are immutable after sending, and the notification repository rejects deletion.

Notifications use the existing offline queue, Drive storage and Firestore synchronization. Cross-device delivery requires a connected shared workspace and sync. The inbox is an application notification feed, not an OS push service. Role restrictions follow the application permission boundary described in SECURITY.md.
