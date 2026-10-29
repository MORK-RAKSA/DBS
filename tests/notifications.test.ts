import { describe, expect, it } from 'vitest';
import { createTestWorkspace } from './helpers';
import {
  sendNotification,
  markNotification,
  clearNotifications,
  restoreNotification,
} from '@/services/notifications';
import { uuid } from '@/lib/id';
import { SchoolDatabase } from '@/services/db/database';

async function workspace() {
  const { db, actor, store } = await createTestWorkspace();
  const staff = await db.repos.users.create({
    email: 'staff@example.com',
    displayName: 'School Staff',
    role: 'STAFF',
    status: 'ACTIVE',
    permissions: ['STUDENT_VIEW'],
  });
  const teacher = await db.repos.users.create({
    email: 'teacher@example.com',
    displayName: 'Teacher',
    role: 'TEACHER',
    status: 'ACTIVE',
    permissions: [],
  });
  const pending = await db.repos.users.create({
    email: 'pending@example.com',
    displayName: 'Pending user',
    role: 'TEACHER',
    status: 'PENDING',
    permissions: [],
  });
  return { db, actor, staff, teacher, pending, store };
}

describe('saved notifications', () => {
  it('broadcasts to active users with an independent record for each recipient', async () => {
    const { db, actor, staff, teacher, pending } = await workspace();
    const count = await sendNotification(db, {
      title: 'School meeting',
      description: 'Meet at 10:00.',
      audience: { kind: 'ALL' },
    });
    expect(count).toBe(3);
    expect(new Set(db.list('notifications').map((item) => item.recipientId))).toEqual(
      new Set([actor.id, staff.id, teacher.id]),
    );
    expect(db.list('notifications').some((item) => item.recipientId === pending.id)).toBe(false);
    const staffMessage = db.list('notifications').find((item) => item.recipientId === staff.id)!;
    db.actor = staff;
    await markNotification(db, staffMessage.id, true);
    expect(db.read('notifications', staffMessage.id)?.readAt).toBeTruthy();
    expect(
      db
        .list('notifications')
        .filter((item) => item.recipientId !== staff.id)
        .every((item) => item.readAt === null),
    ).toBe(true);
    expect(db.repos.notifications.all()).toHaveLength(1);
    await expect(
      db.repos.notifications.update(staffMessage.id, { title: 'Edited' }),
    ).rejects.toThrow('NOTIFICATION_RECIPIENT_UPDATE');
  });
  it('allows staff/teachers to contact admins and prevents broadcasting or forged senders', async () => {
    const { db, actor, staff, teacher } = await workspace();
    db.actor = teacher;
    await sendNotification(db, {
      title: 'Class update',
      description: 'The classroom needs supplies.',
      audience: { kind: 'ROLE', role: 'ADMIN' },
    });
    await expect(
      sendNotification(db, {
        title: 'Bad broadcast',
        description: 'Test',
        audience: { kind: 'ALL' },
      }),
    ).rejects.toThrow('NOTIFICATION_BROADCAST');
    await expect(
      db.repos.notifications.create({
        batchId: uuid(),
        senderId: actor.id,
        senderName: actor.displayName,
        recipientId: staff.id,
        recipientName: staff.displayName,
        title: 'Forged',
        description: 'Not allowed',
      }),
    ).rejects.toThrow('NOTIFICATION_SEND');
    const sent = db.list('notifications')[0]!;
    expect(db.repos.notifications.get(sent.id)).toBeDefined();
    await expect(markNotification(db, sent.id, true)).rejects.toThrow(
      'NOTIFICATION_RECIPIENT_UPDATE',
    );
    db.actor = staff;
    expect(db.repos.notifications.get(sent.id)).toBeUndefined();
    await expect(
      db.repos.notifications.update(sent.id, { readAt: new Date().toISOString() }),
    ).rejects.toThrow('NOTIFICATION_RECIPIENT_UPDATE');
    db.actor = actor;
    expect(db.repos.notifications.all()).toHaveLength(1);
  });
  it('supports a role or specific user and makes retries idempotent', async () => {
    const { db, staff, teacher } = await workspace();
    const input = {
      title: 'Teachers meeting',
      description: 'Please review the agenda.',
      audience: { kind: 'ROLE' as const, role: 'TEACHER' as const },
      batchId: uuid(),
    };
    await sendNotification(db, input);
    await sendNotification(db, input);
    expect(db.list('notifications')).toHaveLength(1);
    expect(db.list('notifications')[0]?.recipientId).toBe(teacher.id);
    await sendNotification(db, {
      title: 'Personal notice',
      description: 'For the office.',
      audience: { kind: 'USER', userId: staff.id },
    });
    expect(db.list('notifications')).toHaveLength(2);
  });
  it('persists read and cleared states across restart while retaining the message', async () => {
    const { db, staff, store } = await workspace();
    await sendNotification(db, {
      title: 'Reminder',
      description: 'Please check attendance.',
      audience: { kind: 'USER', userId: staff.id },
    });
    const message = db.list('notifications')[0]!;
    db.actor = staff;
    await markNotification(db, message.id, true);
    await clearNotifications(db);
    const stored = db.read('notifications', message.id)!;
    expect(stored.deleted).toBe(false);
    expect(stored.readAt).toBeTruthy();
    expect(stored.clearedAt).toBeTruthy();
    await expect(db.repos.notifications.remove(message.id)).rejects.toThrow(
      'NOTIFICATION_RETAIN_HISTORY',
    );
    const reopened = new SchoolDatabase('notification-restart', store);
    await reopened.init(store);
    reopened.actor = staff;
    expect(reopened.repos.notifications.get(message.id)).toMatchObject({
      title: 'Reminder',
      readAt: stored.readAt,
      clearedAt: stored.clearedAt,
      deleted: false,
    });
    await restoreNotification(reopened, message.id);
    await markNotification(reopened, message.id, false);
    expect(reopened.repos.notifications.get(message.id)).toMatchObject({
      readAt: null,
      clearedAt: null,
      deleted: false,
    });
  });
});
