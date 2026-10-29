import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { useAppStore } from '@/stores/app-store';
import { cn } from '@/lib/utils';

export function SyncIndicator({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const syncState = useAppStore((state) => state.syncState);
  const syncing = useAppStore((state) => state.syncing);
  const online = useAppStore((state) => state.online);
  const driveKind = useAppStore((state) => state.driveKind);
  const conflicts = useAppStore((state) => state.conflicts);
  const pending = syncState.pendingCount;

  const hasConflict = conflicts.length > 0;

  return (
    <Link
      to="/sync"
      title={syncState.lastSyncAt ? t('sync.lastSync') : t('sync.never')}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-all duration-150 hover:bg-muted/70 active:scale-98',
        hasConflict
          ? 'border-destructive/40 bg-destructive/8 text-destructive'
          : online
            ? 'border-emerald-500/25 bg-emerald-500/8 text-emerald-800 dark:text-emerald-300'
            : 'border-border/80 bg-muted/40 text-muted-foreground',
        compact && 'px-2',
      )}
    >
      {hasConflict ? (
        <AlertTriangle className="size-3.5 text-destructive animate-pulse" />
      ) : syncing ? (
        <RefreshCw className="size-3.5 animate-spin text-info" />
      ) : online ? (
        <span className="relative flex size-2 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
        </span>
      ) : (
        <span className="inline-flex size-2 shrink-0 rounded-full bg-slate-400" />
      )}

      {!compact ? (
        <span className="font-medium">
          {hasConflict
            ? `${t('sync.conflict')} (${conflicts.length})`
            : syncing
              ? t('sync.syncing')
              : online
                ? t('sync.networkOnline')
                : t('sync.networkOffline')}
        </span>
      ) : null}

      {pending > 0 && !hasConflict ? (
        <span className="rounded-full bg-warning/25 px-1.5 text-[10px] font-semibold text-warning-foreground dark:text-warning">
          {pending}
        </span>
      ) : null}

      {driveKind === 'local' && !compact ? (
        <span className="hidden text-[10px] text-muted-foreground lg:inline">
          {t('sync.testMode')}
        </span>
      ) : null}
    </Link>
  );
}
