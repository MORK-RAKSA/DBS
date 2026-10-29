import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Chrome for full-page record forms.
 *
 * Long forms (student, guardian, teacher, staff) live on their own route so the
 * user gets room to work, a stable URL and normal back/forward behaviour. Short
 * forms stay in dialogs.
 */
export function RecordFormLayout({
  backTo,
  backLabel,
  title,
  description,
  meta,
  children,
  className,
}: {
  backTo: string;
  backLabel: string;
  title: string;
  description?: string;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('animate-page mx-auto w-full max-w-7xl space-y-5', className)}>
      <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
        <Link to={backTo}>
          <ArrowLeft className="size-4" />
          {backLabel}
        </Link>
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
          {description ? (
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {meta ? <div className="flex items-center gap-2">{meta}</div> : null}
      </div>

      {children}
    </div>
  );
}

/** Card wrapper used by form sections on full pages. */
export function FormCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-xl border bg-card p-5 shadow-card sm:p-6', className)}>
      {children}
    </div>
  );
}
