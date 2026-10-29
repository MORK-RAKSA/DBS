import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { usePermissions } from '@/hooks/use-permissions';
import type { Permission } from '@/types/permissions';
import { EmptyState } from '@/components/feedback/empty-state';

export function RequirePermission({
  permission,
  anyOf,
  children,
}: {
  permission?: Permission;
  anyOf?: Permission[];
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { can, canAny } = usePermissions();
  const allowed = permission ? can(permission) : anyOf ? canAny(anyOf) : true;
  if (!allowed) {
    return (
      <EmptyState
        icon={<ShieldAlert className="size-5" />}
        title={t('common.noPermission')}
        description={t('permissions.warning')}
      />
    );
  }
  return <>{children}</>;
}
