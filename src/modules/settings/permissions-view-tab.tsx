import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Info, ShieldCheck, X } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/primitives';
import { useCollection } from '@/hooks/use-data';
import {
  DEFAULT_STAFF_PERMISSIONS,
  DEFAULT_TEACHER_PERMISSIONS,
  expandPermissions,
  PERMISSION_GROUPS,
  PERMISSIONS,
} from '@/types/permissions';
import type { Role } from '@/types/domain';

export function PermissionsViewTab() {
  const { t } = useTranslation();
  const users = useCollection('users');
  const [viewTarget, setViewTarget] = useState<string>('role:ADMIN');

  const { effectivePermissions } = useMemo(() => {
    if (viewTarget.startsWith('role:')) {
      const role = viewTarget.replace('role:', '') as Role;
      if (role === 'ADMIN') {
        return {
          title: `${t('roles.ADMIN')} (${t('users.adminNote')})`,
          effectivePermissions: new Set(PERMISSIONS),
          description: t('users.adminNote') || 'Administrators have unrestricted access to all modules and operations.',
        };
      }
      if (role === 'TEACHER') {
        const set = expandPermissions([...DEFAULT_TEACHER_PERMISSIONS]);
        return {
          title: `${t('roles.TEACHER')} (Default)`,
          effectivePermissions: set,
          description: 'Standard teaching permissions: manage attendance and enter examination scores for assigned classes/subjects.',
        };
      }
      if (role === 'STAFF') {
        const set = expandPermissions([...DEFAULT_STAFF_PERMISSIONS]);
        return {
          title: `${t('roles.STAFF')} (Default)`,
          effectivePermissions: set,
          description: 'Authorized school operations: view school-wide classes, attendance, students, and generate reports.',
        };
      }
    }

    if (viewTarget.startsWith('user:')) {
      const userId = viewTarget.replace('user:', '');
      const user = users.find((u) => u.id === userId);
      if (user) {
        if (user.role === 'ADMIN') {
          return {
            title: `${user.displayName} (Admin)`,
            effectivePermissions: new Set(PERMISSIONS),
            description: 'This user is an Administrator with full permissions.',
          };
        }
        const set = expandPermissions(user.permissions);
        return {
          title: `${user.displayName} (${t(`roles.${user.role}`)})`,
          effectivePermissions: set,
          description: `Custom permissions assigned to user ${user.email}.`,
        };
      }
    }

    return {
      title: 'Administrator',
      effectivePermissions: new Set(PERMISSIONS),
      description: 'Full system access.',
    };
  }, [viewTarget, users, t]);

  return (
    <div className="space-y-4">
      {/* Informational Read-Only Banner */}
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-semibold text-sm flex items-center gap-1.5">
              <ShieldCheck className="size-4 text-primary" />
              <span>{t('permissions.title')}</span>
            </h3>
            <p className="text-xs text-muted-foreground">{t('permissions.subtitle')}</p>
          </div>
          <Badge variant="outline" className="text-xs font-normal shrink-0">
            {t('common.viewOnly') || 'Read-Only View'}
          </Badge>
        </div>

        <div className="flex items-center gap-2 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
          <Info className="size-4 text-primary shrink-0" />
          <p>
            {t('permissions.readOnlyHint') ||
              'This reference view displays the exact permissions granted to each role and user account in the system.'}
          </p>
        </div>

        {/* Target Selector */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <label className="text-xs font-medium text-muted-foreground sm:w-32 shrink-0">
            {t('permissions.inspect') || 'Inspect Permissions'}:
          </label>
          <div className="flex-1 max-w-md">
            <Select value={viewTarget} onValueChange={setViewTarget}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="role:ADMIN">Role: {t('roles.ADMIN')} (Full Access)</SelectItem>
                <SelectItem value="role:STAFF">Role: {t('roles.STAFF')} (Default)</SelectItem>
                <SelectItem value="role:TEACHER">Role: {t('roles.TEACHER')} (Default)</SelectItem>
                {users.length > 0 ? (
                  <>
                    <div className="px-2 py-1.5 text-[11px] font-semibold text-muted-foreground uppercase border-t mt-1">
                      {t('users.title')}
                    </div>
                    {users.map((user) => (
                      <SelectItem key={user.id} value={`user:${user.id}`}>
                        {user.displayName} ({user.email}) · {user.role}
                      </SelectItem>
                    ))}
                  </>
                ) : null}
              </SelectContent>
            </Select>
          </div>
          <Badge variant="secondary" className="text-xs shrink-0 self-start sm:self-auto py-1">
            {effectivePermissions.size} / {PERMISSIONS.length} {t('permissions.count', { count: effectivePermissions.size })}
          </Badge>
        </div>
      </div>

      {/* Permissions Breakdown by Group */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PERMISSION_GROUPS.map((group) => {
          const totalInGroup = group.permissions.length;
          const grantedInGroup = group.permissions.filter((p) => effectivePermissions.has(p)).length;

          return (
            <div key={group.id} className="rounded-xl border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b pb-2.5">
                <div>
                  <h4 className="font-semibold text-sm">{t(group.labelKey)}</h4>
                  <p className="text-[11px] text-muted-foreground">
                    {grantedInGroup} of {totalInGroup} granted
                  </p>
                </div>
                <Badge variant={grantedInGroup === totalInGroup ? 'default' : grantedInGroup > 0 ? 'secondary' : 'muted'}>
                  {grantedInGroup === totalInGroup
                    ? 'Full'
                    : grantedInGroup > 0
                      ? 'Partial'
                      : 'None'}
                </Badge>
              </div>

              <div className="space-y-2">
                {group.permissions.map((p) => {
                  const has = effectivePermissions.has(p);
                  return (
                    <div
                      key={p}
                      className="flex items-start justify-between gap-2 rounded-lg p-2 transition-colors bg-muted/20"
                    >
                      <div className="space-y-0.5">
                        <p className="text-xs font-medium text-foreground">{t(`permissions.${p}`)}</p>
                        <p className="text-[10px] font-mono text-muted-foreground">{p}</p>
                      </div>
                      <div className="shrink-0 pt-0.5">
                        {has ? (
                          <span className="flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <Check className="size-3" />
                            {t('common.yes') || 'Granted'}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            <X className="size-3" />
                            {t('common.no') || 'No'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
