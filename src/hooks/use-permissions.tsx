import { useMemo, type ReactNode } from 'react';
import { useAppStore } from '@/stores/app-store';
import {
  expandPermissions,
  permissionsForRole,
  type Permission,
} from '@/types/permissions';

export function usePermissions() {
  const actor = useAppStore((state) => state.actor);
  const effective = useMemo(() => {
    if (!actor) return new Set<Permission>();
    return permissionsForRole(actor.role, actor.permissions);
  }, [actor]);

  return {
    actor,
    role: actor?.role ?? null,
    effective,
    can: (permission: Permission) => effective.has(permission),
    canAny: (permissions: readonly Permission[]) =>
      permissions.some((permission) => effective.has(permission)),
    canAll: (permissions: readonly Permission[]) =>
      permissions.every((permission) => effective.has(permission)),
    expandedGrants: actor ? [...expandPermissions(actor.permissions)] : [],
  };
}

export function Can({
  permission,
  anyOf,
  children,
  fallback = null,
}: {
  permission?: Permission;
  anyOf?: Permission[];
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { can, canAny } = usePermissions();
  const allowed = permission ? can(permission) : anyOf ? canAny(anyOf) : true;
  return <>{allowed ? children : fallback}</>;
}
