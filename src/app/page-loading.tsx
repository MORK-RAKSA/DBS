import { useTranslation } from 'react-i18next';
import { LoadingSpinner } from '@/components/feedback/loading-spinner';
import { cn } from '@/lib/utils';

export function PageLoading({ message, className }: { message?: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={cn(
        'flex min-h-[45vh] flex-col items-center justify-center gap-4 px-4 py-8 text-muted-foreground',
        className,
      )}
    >
      <LoadingSpinner />
      <span className="max-w-sm text-center text-sm leading-relaxed">
        {message || t('common.loading')}
      </span>
    </div>
  );
}
