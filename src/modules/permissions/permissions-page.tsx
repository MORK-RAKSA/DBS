import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge, Checkbox, Separator } from '@/components/ui/primitives';
import { EmptyState } from '@/components/feedback/empty-state';
import { useCollection } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import { errorMessage } from '@/lib/utils';
import {
  expandPermissions,
  PERMISSIONS,
  PERMISSION_GROUPS,
  PERMISSION_IMPLICATIONS,
  type Permission,
} from '@/types/permissions';

export function PermissionsPage() {
  const { t } = useTranslation();
  const users = useCollection('users');
  const { can } = usePermissions();
  const staffUsers = users.filter((user) => user.role === 'STAFF');
  const [selectedId, setSelectedId] = useState(staffUsers[0]?.id ?? '');
  const selected = users.find((user) => user.id === selectedId) ?? null;
  const [grants, setGrants] = useState<Set<string>>(new Set(selected?.permissions ?? []));
  const [busy, setBusy] = useState(false);

  function chooseUser(id: string) {
    setSelectedId(id);
    const user = users.find((item) => item.id === id);
    setGrants(new Set(user?.permissions ?? []));
  }

  const effective = useMemo(() => expandPermissions([...grants]), [grants]);

  function toggle(permission: Permission) {
    setGrants((value) => {
      const next = new Set(value);
      if (effective.has(permission)) {
        next.delete(permission);
        // Remove grants that imply the permission so the matrix stays honest.
        for (const [key, implied] of Object.entries(PERMISSION_IMPLICATIONS)) {
          if (implied.includes(permission)) next.delete(key);
        }
      } else {
        next.add(permission);
      }
      return next;
    });
  }

  async function save() {
    if (!selected) return;
    setBusy(true);
    try {
      await getDb().repos.users.update(selected.id, { permissions: Array.from(effective) });
      setGrants(new Set(Array.from(effective)));
      toast.success(t('permissions.saved'));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title={t('permissions.title')} subtitle={t('permissions.subtitle')} />

      <div className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <p>{t('permissions.warning')}</p>
      </div>

      {staffUsers.length === 0 ? (
        <EmptyState title={t('permissions.selectUser')} description={t('users.staffNote')} />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[280px_1fr]">
          <Card className="h-fit">
            <CardHeader><CardTitle className="text-sm">{t('permissions.selectUser')}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <Select value={selectedId} onValueChange={chooseUser}>
                <SelectTrigger><SelectValue placeholder={t('permissions.selectUser')} /></SelectTrigger>
                <SelectContent>
                  {staffUsers.map((user) => (
                    <SelectItem key={user.id} value={user.id}>{user.displayName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selected ? (
                <div className="space-y-1 rounded-md border bg-muted/30 p-2.5 text-xs">
                  <p className="font-medium">{selected.displayName}</p>
                  <p className="truncate text-muted-foreground">{selected.email}</p>
                  <div className="flex items-center gap-1 pt-1">
                    <ShieldCheck className="size-3.5 text-primary" />
                    <span>{t('permissions.count', { count: effective.size })}</span>
                  </div>
                </div>
              ) : null}
              <p className="text-[11px] text-muted-foreground">{t('permissions.adminFull')}</p>
              <Separator />
              <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                <Lock className="mt-0.5 size-3.5 shrink-0" />
                {t('permissions.warning')}
              </p>
            </CardContent>
          </Card>

          <div className="space-y-4">
            {PERMISSION_GROUPS.map((group) => {
              const groupGranted = group.permissions.filter((permission) => effective.has(permission)).length;
              const allGranted = groupGranted === group.permissions.length;
              return (
                <Card key={group.id}>
                  <CardHeader className="flex-row items-center justify-between space-y-0">
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-sm">{t(group.labelKey)}</CardTitle>
                      <Badge variant={groupGranted > 0 ? 'default' : 'muted'}>{groupGranted}/{group.permissions.length}</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={!can('PERMISSION_MANAGE')}
                        onClick={() => {
                          setGrants((value) => {
                            const next = new Set(value);
                            for (const permission of group.permissions) {
                              if (allGranted) next.delete(permission);
                              else next.add(permission);
                            }
                            return next;
                          });
                        }}
                      >
                        {allGranted ? t('permissions.clearGroup') : t('permissions.selectAll')}
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {group.permissions.map((permission) => (
                      <label
                        key={permission}
                        className="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs hover:border-primary/40"
                      >
                        <Checkbox
                          checked={effective.has(permission)}
                          disabled={!can('PERMISSION_MANAGE')}
                          onCheckedChange={() => toggle(permission)}
                        />
                        <span className="truncate">{t(`permissions.names.${permission}`)}</span>
                      </label>
                    ))}
                  </CardContent>
                </Card>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">
                {t('permissions.effective')}: {effective.size} / {PERMISSIONS.length}
              </p>
              <Button onClick={save} loading={busy} disabled={!selected || !can('PERMISSION_MANAGE')}>
                {t('permissions.save')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
