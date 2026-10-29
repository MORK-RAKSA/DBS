import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, KeyRound, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { DataTable } from '@/components/data/data-table';
import { StatusBadge } from '@/components/data/status-badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Avatar, Badge } from '@/components/ui/primitives';
import { useCollection } from '@/hooks/use-data';
import { formatDateTime } from '@/lib/date';
import { expandPermissions, PERMISSION_GROUPS } from '@/types/permissions';
import type { EntityOf } from '@/types/domain';

export function UsersViewTab() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const users = useCollection('users');
  const staff = useCollection('staff');
  const teachers = useCollection('teachers');
  const [selectedUser, setSelectedUser] = useState<EntityOf<'users'> | null>(null);

  const staffMap = useMemo(() => new Map(staff.map((m) => [m.id, m])), [staff]);
  const teacherMap = useMemo(() => new Map(teachers.map((tc) => [tc.id, tc])), [teachers]);

  const activeUsersCount = useMemo(
    () => users.filter((u) => u.status === 'ACTIVE').length,
    [users],
  );

  const adminUsersCount = useMemo(
    () => users.filter((u) => u.role === 'ADMIN').length,
    [users],
  );

  const columns = useMemo<ColumnDef<EntityOf<'users'>, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('users.displayName'),
        accessorFn: (user) => user.displayName,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setSelectedUser(row.original)}
            className="flex items-center gap-3 text-left group cursor-pointer"
          >
            <Avatar
              name={row.original.displayName || '?'}
              src={row.original.avatarUrl}
              className="size-8 text-xs shrink-0"
            />
            <div>
              <p className="font-medium group-hover:text-primary transition-colors">{row.original.displayName}</p>
              <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
                <span>{row.original.email}</span>
                {row.original.username && (
                  <span className="font-mono bg-muted px-1 rounded text-[10px] text-foreground font-medium">
                    @{row.original.username}
                  </span>
                )}
              </div>
            </div>
          </button>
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
        id: 'linkedPerson',
        header: t('users.staffMember'),
        cell: ({ row }) => {
          if (row.original.staffMemberId) {
            const member = staffMap.get(row.original.staffMemberId);
            return member ? (
              <span className="text-xs">
                {member.khmerName} ({t('nav.staff')})
              </span>
            ) : '—';
          }
          if (row.original.teacherId) {
            const tc = teacherMap.get(row.original.teacherId);
            return tc ? (
              <span className="text-xs">
                {tc.khmerName} ({t('nav.teachers')})
              </span>
            ) : '—';
          }
          return '—';
        },
      },
      {
        accessorKey: 'status',
        header: t('users.status'),
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: 'lastLoginAt',
        header: t('users.lastLogin'),
        cell: ({ row }) =>
          row.original.lastLoginAt ? (
            <span className="text-xs">{formatDateTime(row.original.lastLoginAt, language)}</span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          ),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setSelectedUser(row.original)}
              aria-label={t('common.view') || 'View User'}
            >
              <Eye className="size-4" />
            </Button>
          </div>
        ),
      },
    ],
    [t, language, staffMap, teacherMap],
  );

  const selectedPermissions = useMemo(() => {
    if (!selectedUser) return new Set<string>();
    return expandPermissions(selectedUser.permissions);
  }, [selectedUser]);

  return (
    <div className="space-y-4">
      {/* Quick Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border bg-card p-3.5 flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Users className="size-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('users.title')}</p>
            <p className="text-lg font-bold">{users.length}</p>
          </div>
        </div>
        <div className="rounded-xl border bg-card p-3.5 flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <UserCheck className="size-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('status.ACTIVE')}</p>
            <p className="text-lg font-bold">{activeUsersCount}</p>
          </div>
        </div>
        <div className="rounded-xl border bg-card p-3.5 flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <ShieldCheck className="size-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('roles.ADMIN')}</p>
            <p className="text-lg font-bold">{adminUsersCount}</p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-sm">{t('users.title')}</h3>
            <p className="text-xs text-muted-foreground">{t('users.subtitle')}</p>
          </div>
          <Badge variant="outline" className="text-xs font-normal">
            {t('common.viewOnly') || 'Read-Only View'}
          </Badge>
        </div>

        <DataTable
          data={users}
          columns={columns}
          getRowId={(user) => user.id}
          searchPlaceholder={t('common.searchPlaceholder')}
          emptyTitle={t('common.noData')}
        />
      </div>

      {/* Read-Only User Details Dialog */}
      <Dialog open={Boolean(selectedUser)} onOpenChange={(val) => !val && setSelectedUser(null)}>
        {selectedUser ? (
          <DialogContent wide>
            <DialogHeader>
              <div className="flex items-center justify-between gap-4">
                <DialogTitle className="text-base font-bold">
                  {t('users.title')} · {selectedUser.displayName}
                </DialogTitle>
                <StatusBadge status={selectedUser.status} />
              </div>
            </DialogHeader>

            <div className="space-y-4 max-h-[72vh] overflow-y-auto pr-1 scrollbar-thin">
              {/* Profile Card */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-xl border bg-muted/20 p-4">
                <Avatar
                  name={selectedUser.displayName || '?'}
                  src={selectedUser.avatarUrl}
                  className="size-16 rounded-full text-base ring-2 ring-primary/20"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="text-lg font-bold truncate">{selectedUser.displayName}</h2>
                  <p className="text-sm text-muted-foreground truncate">{selectedUser.email}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                    <Badge variant={selectedUser.role === 'ADMIN' ? 'default' : 'secondary'}>
                      {t(`roles.${selectedUser.role}`)}
                    </Badge>
                    {selectedUser.username && (
                      <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-foreground font-medium">
                        @{selectedUser.username}
                      </span>
                    )}
                    {selectedUser.lastLoginAt ? (
                      <span>
                        {t('users.lastLogin')}: {formatDateTime(selectedUser.lastLoginAt, language)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Linked Profiles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground">{t('users.role')}</p>
                  <p className="font-medium">{t(`roles.${selectedUser.role}`)}</p>
                </div>
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground">{t('common.status')}</p>
                  <p className="font-medium">{t(`status.${selectedUser.status}`)}</p>
                </div>
                {selectedUser.staffMemberId ? (
                  <div className="rounded-lg border p-3 bg-card space-y-1 sm:col-span-2">
                    <p className="text-xs text-muted-foreground">{t('users.staffMember')}</p>
                    <p className="font-medium">
                      {staffMap.get(selectedUser.staffMemberId)?.khmerName} (
                      {staffMap.get(selectedUser.staffMemberId)?.jobTitle || 'Staff'})
                    </p>
                  </div>
                ) : null}
                {selectedUser.teacherId ? (
                  <div className="rounded-lg border p-3 bg-card space-y-1 sm:col-span-2">
                    <p className="text-xs text-muted-foreground">{t('teachers.title')}</p>
                    <p className="font-medium">
                      {teacherMap.get(selectedUser.teacherId)?.khmerName} (
                      {teacherMap.get(selectedUser.teacherId)?.teacherCode})
                    </p>
                  </div>
                ) : null}
              </div>

              {/* Permissions list */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase text-muted-foreground flex items-center gap-1.5">
                    <KeyRound className="size-3.5" />
                    <span>{t('users.permissions')}</span>
                  </h4>
                  <Badge variant="outline" className="text-[11px]">
                    {selectedUser.role === 'ADMIN'
                      ? t('users.adminNote')
                      : `${selectedPermissions.size} ${t('permissions.count', { count: selectedPermissions.size })}`}
                  </Badge>
                </div>

                {selectedUser.role === 'ADMIN' ? (
                  <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                    {t('users.adminNote')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {PERMISSION_GROUPS.map((group) => {
                      const grantedInGroup = group.permissions.filter((p) =>
                        selectedPermissions.has(p),
                      );
                      if (grantedInGroup.length === 0) return null;

                      return (
                        <div key={group.id} className="rounded-lg border bg-card p-3 space-y-2">
                          <p className="text-xs font-semibold text-foreground">
                            {t(group.labelKey)} ({grantedInGroup.length}/{group.permissions.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {grantedInGroup.map((p) => (
                              <Badge key={p} variant="secondary" className="text-[11px] gap-1 font-normal">
                                <ShieldCheck className="size-3 text-primary" />
                                <span>{t(`permissions.${p}`)}</span>
                              </Badge>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setSelectedUser(null)}>
                {t('common.close')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
