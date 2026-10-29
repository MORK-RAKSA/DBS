import { useCallback, useMemo, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, Copy, Mail, Plus, RefreshCw, Send, ShieldCheck, UserX } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { StatusBadge } from '@/components/data/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Field, FormGrid } from '@/components/forms/field';
import { Badge } from '@/components/ui/primitives';
import { Label } from '@/components/ui/input';
import { useCollection, useSchool } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb, generateUserInvite } from '@/services/runtime';
import { buildInviteEmail, buildInviteUrl, generateInviteToken, hashPassword, parseInviteToken } from '@/services/auth/passwords';
import { formatDateTime } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import { uuid } from '@/lib/id';
import { DEFAULT_STAFF_PERMISSIONS, DEFAULT_TEACHER_PERMISSIONS, expandPermissions } from '@/types/permissions';
import type { EntityOf, Role, UserStatus } from '@/types/domain';

export function UsersPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const users = useCollection('users');
  const staff = useCollection('staff');
  const { can } = usePermissions();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EntityOf<'users'> | null>(null);
  const [inviteTarget, setInviteTarget] = useState<EntityOf<'users'> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const staffMap = useMemo(() => new Map(staff.map((member) => [member.id, member])), [staff]);

  const setStatus = useCallback(
    async (user: EntityOf<'users'>, status: UserStatus) => {
      setBusyId(user.id);
      try {
        await getDb().repos.users.update(user.id, { status });
        toast.success(status === 'ACTIVE' ? t('users.approved') : t('users.suspendedToast'));
      } catch (error) {
        toast.error(errorMessage(error));
      } finally {
        setBusyId(null);
      }
    },
    [t],
  );

  const columns = useMemo<ColumnDef<EntityOf<'users'>, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('users.displayName'),
        accessorFn: (user) => user.displayName,
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{row.original.displayName}</p>
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
              <span>{row.original.email}</span>
              {row.original.username && (
                <span className="font-mono bg-muted px-1.5 py-0.2 rounded text-[10px] text-foreground font-medium">
                  @{row.original.username}
                </span>
              )}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'role',
        header: t('users.role'),
        cell: ({ row }) => (
          <Badge variant={row.original.role === 'ADMIN' ? 'default' : 'secondary'}>
            {t(`roles.${row.original.role}`)}
          </Badge>
        ),
      },
      {
        accessorKey: 'permissions',
        header: t('users.permissions'),
        cell: ({ row }) =>
          row.original.role === 'ADMIN' ? (
            <span className="text-xs text-muted-foreground">{t('users.adminNote')}</span>
          ) : (
            <span className="text-xs">{t('permissions.count', { count: expandPermissions(row.original.permissions).size })}</span>
          ),
      },
      {
        id: 'staff',
        header: t('users.staffMember'),
        cell: ({ row }) =>
          row.original.staffMemberId ? staffMap.get(row.original.staffMemberId)?.khmerName ?? '—' : '—',
      },
      { accessorKey: 'status', header: t('users.status'), cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        accessorKey: 'lastLoginAt',
        header: t('users.lastLogin'),
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.lastLoginAt ? formatDateTime(row.original.lastLoginAt, language) : t('users.never')}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            {can('USER_MANAGE') ? (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Send invite"
                  title="Send invite or copy link"
                  onClick={() => setInviteTarget(row.original)}
                >
                  <Mail className="size-4 text-primary" />
                </Button>
                {row.original.status === 'PENDING' ? (
                  <Button variant="ghost" size="icon-sm" aria-label={t('users.approve')} onClick={() => void setStatus(row.original, 'ACTIVE')} disabled={busyId === row.original.id}>
                    <Check className="size-4 text-success" />
                  </Button>
                ) : null}
                {row.original.status === 'ACTIVE' && row.original.role !== 'ADMIN' ? (
                  <Button variant="ghost" size="icon-sm" aria-label={t('users.suspend')} onClick={() => void setStatus(row.original, 'SUSPENDED')} disabled={busyId === row.original.id}>
                    <UserX className="size-4 text-destructive" />
                  </Button>
                ) : null}
                {row.original.status === 'SUSPENDED' ? (
                  <Button variant="ghost" size="sm" onClick={() => void setStatus(row.original, 'ACTIVE')} disabled={busyId === row.original.id}>
                    {t('users.reactivate')}
                  </Button>
                ) : null}
                <Button variant="ghost" size="icon-sm" aria-label={t('users.managePermissions')} onClick={() => { setEditing(row.original); setOpen(true); }}>
                  <ShieldCheck className="size-4" />
                </Button>
              </>
            ) : null}
          </div>
        ),
      },
    ],
    [t, language, staffMap, can, busyId, setStatus],
  );

  return (
    <div>
      <PageHeader
        title={t('users.title')}
        subtitle={t('users.subtitle')}
        actions={
          can('USER_MANAGE') ? (
            <Button onClick={() => { setEditing(null); setOpen(true); }}>
              <Plus className="size-4" />
              {t('users.add')}
            </Button>
          ) : null
        }
      />
      <p className="mb-3 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Invite new team members or manage roles and permissions. Users can log in with a username/password or Google Account.
      </p>
      <DataTable
        data={users}
        columns={columns}
        getRowId={(user) => user.id}
        searchPlaceholder={t('common.searchPlaceholder')}
        emptyTitle={t('users.noUsers')}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          <UserForm
            user={editing}
            onClose={() => setOpen(false)}
            onOpenInvite={(created) => setInviteTarget(created)}
          />
        ) : null}
      </Dialog>
      <Dialog open={Boolean(inviteTarget)} onOpenChange={(val) => !val && setInviteTarget(null)}>
        {inviteTarget ? <InviteDialog user={inviteTarget} onClose={() => setInviteTarget(null)} /> : null}
      </Dialog>
    </div>
  );
}

function UserForm({
  user,
  onClose,
  onOpenInvite,
}: {
  user: EntityOf<'users'> | null;
  onClose: () => void;
  onOpenInvite?: (created: EntityOf<'users'>) => void;
}) {
  const { t } = useTranslation();
  const staff = useCollection('staff');
  const [email, setEmail] = useState(user?.email ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(user?.role ?? 'STAFF');
  const [status, setStatus] = useState<UserStatus>(user?.status ?? (user ? 'ACTIVE' : 'PENDING'));
  const [staffMemberId, setStaffMemberId] = useState(user?.staffMemberId ?? '');
  const [teacherId, setTeacherId] = useState(user?.teacherId ?? '');
  const [notes, setNotes] = useState(user?.notes ?? '');
  const teachers = useCollection('teachers');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      const cleanEmail = email.trim().toLowerCase();
      const cleanUsername = username.trim().toLowerCase() || cleanEmail.split('@')[0] || '';
      const cleanDisplayName = displayName.trim();

      // Check username uniqueness if set
      if (cleanUsername) {
        const duplicateUsername = db.list('users').find(
          (u) => !u.deleted && u.id !== user?.id && u.username && u.username.toLowerCase() === cleanUsername,
        );
        if (duplicateUsername) {
          throw new Error('This username is already taken by another user.');
        }
      }

      // Check email uniqueness if set
      const duplicateEmail = db.list('users').find(
        (u) => !u.deleted && u.id !== user?.id && u.email.toLowerCase() === cleanEmail,
      );
      if (duplicateEmail) {
        throw new Error('This email address is already registered.');
      }

      let passwordHash = user?.passwordHash ?? '';
      let passwordSalt = user?.passwordSalt ?? '';
      if (password.trim()) {
        const hashed = await hashPassword(password.trim());
        passwordHash = hashed.hash;
        passwordSalt = hashed.salt;
      }

      const targetUserId = user?.id ?? uuid();
      let inviteToken = user?.inviteToken ?? null;
      let inviteExpiresAt = user?.inviteExpiresAt ?? null;
      // If new user and no password given, generate a portable, self-contained invite token
      if (!user && !password.trim()) {
        const expiresAtMs = Date.now() + 30 * 24 * 60 * 60 * 1000;
        inviteToken = generateInviteToken({
          userId: targetUserId,
          email: cleanEmail,
          displayName: cleanDisplayName,
          role,
          schoolId: db.school()?.id,
          exp: expiresAtMs,
        });
        inviteExpiresAt = new Date(expiresAtMs).toISOString();
      }

      const payload = {
        email: cleanEmail,
        username: cleanUsername,
        displayName: cleanDisplayName,
        role,
        status: !user && !password.trim() ? ('PENDING' as UserStatus) : status,
        staffMemberId: role === 'STAFF' ? (staffMemberId || null) : null,
        teacherId: role === 'TEACHER' ? (teacherId || null) : null,
        notes,
        passwordHash,
        passwordSalt,
        inviteToken,
        inviteExpiresAt,
        avatarUrl: user?.avatarUrl ?? null,
      };

      let savedUser: EntityOf<'users'>;
      if (user) {
        const permissions =
          user.permissions.length === 0
            ? (role === 'STAFF' ? DEFAULT_STAFF_PERMISSIONS : role === 'TEACHER' ? DEFAULT_TEACHER_PERMISSIONS : [])
            : user.permissions;
        savedUser = await db.repos.users.update(user.id, { ...payload, permissions });
        toast.success(t('common.savedLocally'));
      } else {
        savedUser = await db.repos.users.create(
          {
            ...payload,
            googleSub: '',
            permissions: role === 'STAFF' ? DEFAULT_STAFF_PERMISSIONS : role === 'TEACHER' ? DEFAULT_TEACHER_PERMISSIONS : [],
            lastLoginAt: null,
            phone: '',
          },
          { id: targetUserId },
        );
        toast.success(t('common.savedLocally'));
      }

      onClose();
      if (!user && inviteToken) {
        onOpenInvite?.(savedUser);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>{user ? t('users.edit') : t('users.add')}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4">
        <FormGrid>
          <Field label={t('users.email')} required>
            <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@school.edu.kh" />
          </Field>
          <Field label={t('users.displayName')} required>
            <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
          </Field>
          <Field label="Username">
            <Input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="e.g. sokha (leave empty to use email prefix)"
            />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={user ? 'Leave blank to keep current' : 'Leave blank to invite via link'}
            />
          </Field>
          <Field label={t('users.role')} required>
            <Select value={role} onValueChange={(value) => setRole(value as Role)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ADMIN">{t('roles.ADMIN')}</SelectItem>
                <SelectItem value="STAFF">{t('roles.STAFF')}</SelectItem>
                <SelectItem value="TEACHER">{t('roles.TEACHER') || 'Teacher'}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('users.status')} required>
            <Select value={status} onValueChange={(value) => setStatus(value as UserStatus)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PENDING">{t('users.pending')}</SelectItem>
                <SelectItem value="ACTIVE">{t('users.active')}</SelectItem>
                <SelectItem value="SUSPENDED">{t('users.suspended')}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {role === 'TEACHER' ? (
            <Field label={t('teachers.title')}>
              <Select value={teacherId || 'none'} onValueChange={(value) => setTeacherId(value === 'none' ? '' : value)}>
                <SelectTrigger><SelectValue placeholder={t('teachers.selectTeacher') || 'Select Teacher'} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('common.none')}</SelectItem>
                  {teachers.map((tItem) => (
                    <SelectItem key={tItem.id} value={tItem.id}>{tItem.khmerName} ({tItem.teacherCode})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : (
            <Field label={t('users.staffMember')}>
              <Select value={staffMemberId || 'none'} onValueChange={(value) => setStaffMemberId(value === 'none' ? '' : value)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('common.none')}</SelectItem>
                  {staff.map((member) => (
                    <SelectItem key={member.id} value={member.id}>{member.khmerName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label={t('common.notes')}>
            <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Field>
        </FormGrid>
        <p className="text-[11px] text-muted-foreground">
          {!user && !password.trim()
            ? 'An invitation link will be created automatically. You can copy it or send it directly via email.'
            : role === 'ADMIN'
              ? t('users.adminNote')
              : t('users.staffNote')}
        </p>
        {error ? <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
        <Button onClick={submit} loading={busy} disabled={!email.trim() || !displayName.trim()}>
          {!user && !password.trim() ? 'Create & Get Invite Link' : t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function InviteDialog({
  user,
  onClose,
}: {
  user: EntityOf<'users'> | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const school = useSchool();
  const [token, setToken] = useState(user?.inviteToken || '');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);

  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const [tunnelUrl, setTunnelUrl] = useState(() => {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem('sms.share.tunnel_url') || 'https://p9ljwsdx-1422.asse.devtunnels.ms';
    }
    return 'https://p9ljwsdx-1422.asse.devtunnels.ms';
  });
  const [useTunnel, setUseTunnel] = useState(() => isLocalhost);

  const activeOrigin = useTunnel && tunnelUrl.trim() ? tunnelUrl.trim() : undefined;
  const inviteUrl = buildInviteUrl(token, activeOrigin);

  useEffect(() => {
    if (!user) return;
    const parsed = user.inviteToken ? parseInviteToken(user.inviteToken) : null;
    const isExpired = parsed?.exp
      ? parsed.exp < Date.now()
      : user.inviteExpiresAt
        ? new Date(user.inviteExpiresAt).getTime() < Date.now()
        : false;

    // If no token exists, OR if the token is an opaque legacy token without payload, OR if expired:
    // ALWAYS regenerate a fresh, portable, 30-day self-contained token!
    if (!user.inviteToken || !parsed || isExpired) {
      setLoading(true);
      generateUserInvite(user.id)
        .then((res) => setToken(res.token))
        .catch((err) => toast.error(errorMessage(err)))
        .finally(() => setLoading(false));
    } else {
      setToken(user.inviteToken);
    }
  }, [user]);

  if (!user) return null;

  const schoolName = school?.nameKm || school?.nameEn || 'Don Bosco School';
  const emailData = buildInviteEmail({
    schoolName,
    recipientEmail: user.email,
    recipientName: user.displayName,
    role: user.role,
    inviteUrl,
  });

  async function copyLink() {
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    toast.success('Invitation link copied to clipboard!');
    setTimeout(() => setCopied(false), 3000);
  }

  function sendEmail() {
    window.open(emailData.mailto, '_blank');
  }

  async function handleRegenerate() {
    if (!user) return;
    setLoading(true);
    try {
      const res = await generateUserInvite(user.id);
      setToken(res.token);
      toast.success('Generated new invitation link.');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Mail className="size-5 text-primary" />
          <span>Invite User to School</span>
        </DialogTitle>
      </DialogHeader>

      <div className="space-y-4">
        {/* User Card */}
        <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sm">{user.displayName}</span>
            <Badge variant={user.role === 'ADMIN' ? 'default' : 'secondary'}>{user.role}</Badge>
          </div>
          <p className="text-muted-foreground">{user.email}</p>
        </div>

        {/* Remote sharing helper */}
        {isLocalhost ? (
          <div className="space-y-1.5 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-foreground">Sharing with a remote friend?</span>
              <button
                type="button"
                onClick={() => setUseTunnel(!useTunnel)}
                className="text-primary hover:underline font-medium text-[11px]"
              >
                {useTunnel ? 'Using Dev Tunnel URL' : 'Use Localhost URL'}
              </button>
            </div>
            {useTunnel ? (
              <div className="space-y-1 pt-1">
                <Input
                  value={tunnelUrl}
                  onChange={(e) => {
                    setTunnelUrl(e.target.value);
                    localStorage.setItem('sms.share.tunnel_url', e.target.value.trim());
                  }}
                  placeholder="https://your-tunnel.devtunnels.ms"
                  className="h-8 text-xs font-mono bg-background"
                />
                <p className="text-[10.5px] text-muted-foreground">
                  Your link uses this public tunnel URL so your friend can access it over the internet.
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Invite URL */}
        <div className="space-y-1.5">
          <Label className="text-xs">Invitation Link (Valid for 30 days)</Label>
          <div className="flex items-center gap-2">
            <Input readOnly value={inviteUrl} className="font-mono text-xs bg-muted/40" />
            <Button size="sm" variant="outline" onClick={copyLink} disabled={loading || !token} className="shrink-0 gap-1.5">
              {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>

        {/* Action Buttons: Email or Copy */}
        <div className="flex items-center gap-2 pt-1">
          <Button className="flex-1 gap-2" onClick={sendEmail} disabled={loading || !token}>
            <Send className="size-4" />
            Send Email to User
          </Button>
          <Button variant="outline" size="sm" onClick={handleRegenerate} loading={loading} title="Regenerate link">
            <RefreshCw className="size-3.5" />
          </Button>
        </div>

        <p className="text-[11px] text-muted-foreground">
          When the user opens this link, they can choose their own username & password or log in with their Google account ({user.email}).
        </p>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t('common.close')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
