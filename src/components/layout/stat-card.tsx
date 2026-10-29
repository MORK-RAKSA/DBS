import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/primitives';

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  tone = 'default',
  loading,
  onClick,
}: {
  label: string;
  value: string | number;
  icon?: LucideIcon;
  hint?: string;
  tone?: 'default' | 'success' | 'warning' | 'destructive' | 'info';
  loading?: boolean;
  onClick?: () => void;
}) {
  const toneClass = {
    default: 'bg-primary/10 text-primary',
    success: 'bg-success/12 text-success',
    warning: 'bg-warning/20 text-warning-foreground dark:text-warning',
    destructive: 'bg-destructive/10 text-destructive',
    info: 'bg-info/12 text-info',
  }[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        'flex items-start gap-3 rounded-xl border bg-card p-4 text-left shadow-card transition-colors',
        onClick && 'hover:border-primary/40 hover:bg-muted/30',
        !onClick && 'cursor-default',
      )}
    >
      {Icon ? (
        <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', toneClass)}>
          <Icon className="size-4" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium text-muted-foreground">{label}</span>
        {loading ? (
          <Skeleton className="mt-1 h-7 w-16" />
        ) : (
          <span className="mt-0.5 block text-2xl font-semibold tabular-nums leading-tight">
            {value}
          </span>
        )}
        {hint ? <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{hint}</span> : null}
      </span>
    </button>
  );
}
