import type { SchoolDatabase } from '@/services/db/database';
import type { Role } from '@/types/domain';
import { AppError, PermissionError } from '@/services/db/errors';
import { uuid } from '@/lib/id';
import { nowIso } from '@/lib/date';

export type NotificationAudience =
  { kind: 'ALL' } | { kind: 'ROLE'; role: Role } | { kind: 'USER'; userId: string };
export function notificationRecipients(db: SchoolDatabase, audience: NotificationAudience) {
  const actor = db.actor;
  if (!actor) throw new PermissionError('NOTIFICATION_SEND');
  const active = db.list('users').filter((user) => !user.deleted && user.status === 'ACTIVE');
  if (actor.role !== 'ADMIN') {
    if (audience.kind !== 'ROLE' || audience.role !== 'ADMIN')
      throw new PermissionError('NOTIFICATION_BROADCAST');
    return active.filter((user) => user.role === 'ADMIN');
  }
  return active.filter(
    (user) =>
      audience.kind === 'ALL' ||
      (audience.kind === 'ROLE' ? user.role === audience.role : user.id === audience.userId),
  );
}
export async function sendNotification(
  db: SchoolDatabase,
  input: { title: string; description: string; audience: NotificationAudience; batchId?: string },
) {
  if (!input.title.trim() || !input.description.trim())
    throw new AppError('A title and description are required.', 'VALIDATION');
  const recipients = notificationRecipients(db, input.audience);
  if (!recipients.length) throw new AppError('No active users match this audience.', 'VALIDATION');
  const actor = db.actor!;
  const batchId = input.batchId ?? uuid();
  for (const user of recipients) {
    if (
      db
        .list('notifications')
        .some(
          (item) =>
            item.batchId === batchId && item.recipientId === user.id && item.senderId === actor.id,
        )
    )
      continue;
    await db.repos.notifications.create({
      batchId,
      senderId: actor.id,
      senderName: actor.displayName,
      recipientId: user.id,
      recipientName: user.displayName,
      title: input.title,
      description: input.description,
    });
  }
  return recipients.length;
}
export async function markNotification(db: SchoolDatabase, id: string, read: boolean) {
  const item = db.repos.notifications.get(id);
  if (!item || item.recipientId !== db.actor?.id)
    throw new PermissionError('NOTIFICATION_RECIPIENT_UPDATE');
  await db.repos.notifications.update(id, { readAt: read ? (item.readAt ?? nowIso()) : null });
}
export async function clearNotifications(db: SchoolDatabase) {
  const timestamp = nowIso();
  for (const item of db.repos.notifications
    .all()
    .filter((item) => item.recipientId === db.actor?.id && !item.clearedAt))
    await db.repos.notifications.update(item.id, { clearedAt: timestamp });
}
export async function restoreNotification(db: SchoolDatabase, id: string) {
  await db.repos.notifications.update(id, { clearedAt: null });
}
