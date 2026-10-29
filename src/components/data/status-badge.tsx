import { useTranslation } from 'react-i18next';
import { Badge, type BadgeProps } from '@/components/ui/primitives';

const VARIANTS: Record<string, BadgeProps['variant']> = {
  ACTIVE: 'success',
  PRESENT: 'success',
  SYNCED: 'success',
  APPROVED: 'success',
  PROMOTED: 'success',
  UPLOADED: 'success',
  ACTIVE_EMPLOYMENT: 'success',
  PENDING: 'warning',
  PLANNED: 'warning',
  DRAFT: 'warning',
  LATE: 'warning',
  ON_LEAVE: 'warning',
  QUEUED: 'warning',
  UPLOADING: 'info',
  SYNCING: 'info',
  EXCUSED_LEAVE: 'info',
  ABSENT: 'destructive',
  SICK: 'destructive',
  SUSPENDED: 'destructive',
  FAILED: 'destructive',
  CONFLICT: 'destructive',
  REJECTED: 'destructive',
  WITHDRAWN: 'muted',
  ARCHIVED: 'muted',
  CLOSED: 'muted',
  CANCELLED: 'muted',
  COMPLETED: 'muted',
  LOCAL: 'muted',
  TRANSFERRED: 'info',
  GRADUATED: 'info',
  REPEATING: 'warning',
  APPLIED: 'success',
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const translated = label ?? t(`status.${status}`, { defaultValue: status });
  return (
    <Badge variant={VARIANTS[status] ?? 'secondary'} className={className}>
      {translated}
    </Badge>
  );
}
