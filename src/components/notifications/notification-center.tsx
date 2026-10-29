import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Bell, CheckCheck, Mail, MailOpen, RotateCcw, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge, Tabs, TabsList, TabsTrigger } from '@/components/ui/primitives';
import { Input, Textarea } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Field } from '@/components/forms/field';
import { useCollection } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { EmptyState } from '@/components/feedback/empty-state';
import { getDb } from '@/services/runtime';
import {
  clearNotifications,
  markNotification,
  restoreNotification,
  sendNotification,
  type NotificationAudience,
} from '@/services/notifications';
import { formatDateTime } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import { uuid } from '@/lib/id';
import { toast } from '@/lib/toast';
import type { Role } from '@/types/domain';

export function NotificationCenter() {
  const { t, i18n } = useTranslation();
  const { actor, role } = usePermissions();
  const notifications = useCollection('notifications');
  const users = useCollection('users');
  const [open, setOpen] = useState(false);
  const [compose, setCompose] = useState(false);
  const [tab, setTab] = useState('inbox');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [audience, setAudience] = useState('ALL');
  const [userId, setUserId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const batchId = useRef(uuid());
  const inbox = useMemo(
    () =>
      notifications
        .filter((item) => item.recipientId === actor?.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [notifications, actor?.id],
  );
  const unread = inbox.filter((item) => !item.readAt && !item.clearedAt).length;
  const seen = useRef<{ user: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (!actor) {
      seen.current = null;
      return;
    }
    if (seen.current?.user === actor.id) {
      const incoming = inbox.filter(
        (item) =>
          !seen.current!.ids.has(item.id) &&
          item.senderId !== actor.id &&
          !item.readAt &&
          !item.clearedAt,
      );
      if (incoming.length)
        toast.info(
          incoming.length === 1
            ? incoming[0]!.title
            : t('notifications.newCount', { count: incoming.length }),
          {
            description:
              incoming.length === 1 ? incoming[0]!.description : t('notifications.openHint'),
            action: { label: t('common.view'), onClick: () => setOpen(true) },
          },
        );
    }
    seen.current = { user: actor.id, ids: new Set(inbox.map((item) => item.id)) };
  }, [actor, inbox, t]);
  const sent = notifications
    .filter((item) => item.senderId === actor?.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const visible =
    tab === 'sent'
      ? sent
      : inbox.filter((item) =>
          tab === 'cleared'
            ? Boolean(item.clearedAt)
            : !item.clearedAt && (tab !== 'unread' || !item.readAt),
        );
  const selected = notifications.find(
    (item) =>
      item.id === selectedId &&
      (tab === 'sent' ? item.senderId === actor?.id : item.recipientId === actor?.id),
  );
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    const target: NotificationAudience =
      role !== 'ADMIN'
        ? { kind: 'ROLE', role: 'ADMIN' }
        : audience === 'USER'
          ? { kind: 'USER', userId }
          : audience === 'ALL'
            ? { kind: 'ALL' }
            : { kind: 'ROLE', role: audience as Role };
    await run(async () => {
      const count = await sendNotification(getDb(), {
        title,
        description,
        audience: target,
        batchId: batchId.current,
      });
      toast.success(t('notifications.sentCount', { count }));
      batchId.current = uuid();
      setTitle('');
      setDescription('');
      setCompose(false);
      setTab('sent');
    });
  }
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="relative rounded-xl"
        aria-label={t('notifications.bell', { count: unread })}
        title={t('notifications.title')}
        onClick={() => setOpen(true)}
      >
        <Bell className="size-[18px]" />
        {unread ? (
          <span className="absolute right-0 top-0 min-w-4 rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) {
            setCompose(false);
            setSelectedId(null);
            setError(null);
          }
        }}
      >
        <DialogContent wide>
          <DialogHeader>
            <DialogTitle>
              {compose ? t('notifications.compose') : t('notifications.title')}
            </DialogTitle>
            <DialogDescription>{t('notifications.hint')}</DialogDescription>
          </DialogHeader>
          {compose ? (
            <div className="space-y-4">
              <Button size="sm" variant="ghost" onClick={() => setCompose(false)} disabled={busy}>
                <ArrowLeft className="size-4" />
                {t('notifications.back')}
              </Button>
              {role === 'ADMIN' ? (
                <>
                  <Field label={t('notifications.audience')}>
                    <Select
                      value={audience}
                      onValueChange={(value) => {
                        batchId.current = uuid();
                        setAudience(value);
                      }}
                      disabled={busy}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">{t('notifications.allUsers')}</SelectItem>
                        {(['ADMIN', 'STAFF', 'TEACHER'] as const).map((value) => (
                          <SelectItem key={value} value={value}>
                            {t(`roles.${value}`)}
                          </SelectItem>
                        ))}
                        <SelectItem value="USER">{t('notifications.specificUser')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  {audience === 'USER' ? (
                    <Field label={t('notifications.recipient')}>
                      <Select
                        value={userId}
                        onValueChange={(value) => {
                          batchId.current = uuid();
                          setUserId(value);
                        }}
                        disabled={busy}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={t('notifications.selectUser')} />
                        </SelectTrigger>
                        <SelectContent>
                          {users
                            .filter((user) => user.status === 'ACTIVE')
                            .map((user) => (
                              <SelectItem key={user.id} value={user.id}>
                                {user.displayName} · {t(`roles.${user.role}`)}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  ) : null}
                </>
              ) : (
                <p className="rounded-lg bg-muted p-3 text-sm">{t('notifications.toAdmins')}</p>
              )}
              <Field label={t('notifications.messageTitle')} required>
                <Input
                  maxLength={120}
                  value={title}
                  disabled={busy}
                  onChange={(event) => {
                    batchId.current = uuid();
                    setTitle(event.target.value);
                  }}
                />
              </Field>
              <Field label={t('notifications.description')} required>
                <Textarea
                  maxLength={2000}
                  rows={5}
                  value={description}
                  disabled={busy}
                  onChange={(event) => {
                    batchId.current = uuid();
                    setDescription(event.target.value);
                  }}
                />
              </Field>
              <div className="flex justify-end">
                <Button
                  onClick={() => void send()}
                  loading={busy}
                  disabled={
                    !title.trim() ||
                    !description.trim() ||
                    (role === 'ADMIN' && audience === 'USER' && !userId)
                  }
                >
                  <Send className="size-4" />
                  {t('notifications.send')}
                </Button>
              </div>
            </div>
          ) : selected ? (
            <div className="space-y-4">
              <Button size="sm" variant="ghost" onClick={() => setSelectedId(null)}>
                <ArrowLeft className="size-4" />
                {t('notifications.back')}
              </Button>
              <h3 className="text-lg font-semibold">{selected.title}</h3>
              <p className="text-xs text-muted-foreground">
                {t('notifications.from')}: {selected.senderName} ·{' '}
                {formatDateTime(selected.createdAt, i18n.language === 'km' ? 'km' : 'en')}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                {selected.description}
              </p>
              {selected.recipientId === actor?.id ? (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(() => markNotification(getDb(), selected.id, !selected.readAt))
                    }
                  >
                    {selected.readAt ? (
                      <Mail className="size-4" />
                    ) : (
                      <MailOpen className="size-4" />
                    )}
                    {t(selected.readAt ? 'notifications.markUnread' : 'notifications.markRead')}
                  </Button>
                  {selected.clearedAt ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await restoreNotification(getDb(), selected.id);
                          setSelectedId(null);
                        })
                      }
                    >
                      <RotateCcw className="size-4" />
                      {t('notifications.restore')}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await getDb().repos.notifications.update(selected.id, {
                            clearedAt: new Date().toISOString(),
                          });
                          setSelectedId(null);
                        })
                      }
                    >
                      <X className="size-4" />
                      {t('notifications.clear')}
                    </Button>
                  )}
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap justify-between gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setCompose(true);
                    setError(null);
                  }}
                >
                  <Send className="size-4" />
                  {t('notifications.compose')}
                </Button>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!unread || busy}
                    onClick={() =>
                      void run(async () => {
                        for (const item of inbox.filter((item) => !item.readAt && !item.clearedAt))
                          await markNotification(getDb(), item.id, true);
                      })
                    }
                  >
                    <CheckCheck className="size-4" />
                    {t('notifications.readAll')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!inbox.some((item) => !item.clearedAt) || busy}
                    onClick={() => void run(() => clearNotifications(getDb()))}
                  >
                    {t('notifications.clearAll')}
                  </Button>
                </div>
              </div>
              <Tabs
                value={tab}
                onValueChange={(value) => {
                  setTab(value);
                  setSelectedId(null);
                  setError(null);
                }}
              >
                <TabsList className="flex h-auto flex-wrap">
                  <TabsTrigger value="inbox">{t('notifications.inbox')}</TabsTrigger>
                  <TabsTrigger value="unread">
                    {t('notifications.unread')} {unread ? `(${unread})` : ''}
                  </TabsTrigger>
                  <TabsTrigger value="sent">{t('notifications.sent')}</TabsTrigger>
                  <TabsTrigger value="cleared">{t('notifications.cleared')}</TabsTrigger>
                </TabsList>
              </Tabs>
              <div className="max-h-[50vh] space-y-2 overflow-y-auto">
                {visible.length ? (
                  visible.map((item) => (
                    <button
                      key={item.id}
                      className="w-full rounded-xl border p-3 text-left transition-colors hover:bg-muted/40"
                      disabled={busy}
                      onClick={() => {
                        setSelectedId(item.id);
                        if (tab !== 'sent' && !item.readAt)
                          void run(() => markNotification(getDb(), item.id, true));
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-semibold">{item.title}</p>
                        {!item.readAt && tab !== 'sent' ? (
                          <Badge>{t('notifications.unread')}</Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                        {item.description}
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {tab === 'sent'
                          ? `${t('notifications.to')}: ${item.recipientName}`
                          : `${t('notifications.from')}: ${item.senderName}`}{' '}
                        · {formatDateTime(item.createdAt, i18n.language === 'km' ? 'km' : 'en')}
                      </p>
                    </button>
                  ))
                ) : (
                  <EmptyState title={t('notifications.empty')} />
                )}
              </div>
            </>
          )}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
