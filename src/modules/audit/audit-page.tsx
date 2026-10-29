import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { ScrollText } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { Badge } from '@/components/ui/primitives';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCollection } from '@/hooks/use-data';
import { formatDateTime } from '@/lib/date';
import type { EntityOf } from '@/types/domain';

const ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'RESTORE', 'LOGIN', 'LOGOUT', 'EXPORT', 'SYNC_PUSH', 'SYNC_PULL', 'CONFLICT_RESOLVE', 'PERMISSION_CHANGE', 'YEAR_END_APPLY', 'BACKUP', 'RESTORE_BACKUP', 'SETTINGS_UPDATE'];

export function AuditPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const events = useCollection('auditEvents');
  const [action, setAction] = useState('all');

  const rows = useMemo(
    () =>
      [...events]
        .filter((event) => action === 'all' || event.action === action)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [events, action],
  );

  const columns = useMemo<ColumnDef<EntityOf<'auditEvents'>, unknown>[]>(
    () => [
      {
        accessorKey: 'createdAt',
        header: t('audit.time'),
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {formatDateTime(row.original.createdAt, language)}
          </span>
        ),
      },
      {
        id: 'actor',
        header: t('audit.actor'),
        accessorFn: (event) => `${event.actorEmail} ${event.actorRole}`,
        cell: ({ row }) => (
          <div>
            <p className="text-xs font-medium">{row.original.actorEmail || '—'}</p>
            <p className="text-[10px] uppercase text-muted-foreground">{row.original.actorRole}</p>
          </div>
        ),
      },
      {
        accessorKey: 'action',
        header: t('audit.action'),
        cell: ({ row }) => <Badge variant="secondary">{row.original.action}</Badge>,
      },
      {
        accessorKey: 'entityType',
        header: t('audit.entity'),
        cell: ({ row }) => (
          <span className="text-xs">
            {row.original.entityType}
            <span className="block font-mono text-[10px] text-muted-foreground">
              {row.original.entityId.slice(0, 8)}
            </span>
          </span>
        ),
      },
      {
        accessorKey: 'summary',
        header: t('audit.summary'),
        cell: ({ row }) => <span className="line-clamp-2 max-w-[420px] text-xs">{row.original.summary}</span>,
      },
    ],
    [t, language],
  );

  return (
    <div>
      <PageHeader title={t('audit.title')} subtitle={t('audit.subtitle')} />
      <p className="mb-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <ScrollText className="size-3.5" />
        {t('audit.restrictedHint')}
      </p>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(event) => event.id}
        searchPlaceholder={t('common.searchPlaceholder')}
        initialPageSize={20}
        emptyTitle={t('audit.noEvents')}
        toolbar={
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="h-9 w-[180px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('common.all')}</SelectItem>
              {ACTIONS.map((item) => (
                <SelectItem key={item} value={item}>{item}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
      <p className="mt-2 text-[11px] text-muted-foreground">{t('audit.retention')}</p>
    </div>
  );
}
