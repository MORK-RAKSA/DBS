import { cloneElement, isValidElement, useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { FieldError, Hint, Label } from '@/components/ui/input';

export function Field({
  label,
  children,
  error,
  hint,
  required,
  htmlFor,
  className,
  description,
}: {
  label: string;
  children: ReactNode;
  error?: string;
  hint?: string;
  description?: string;
  required?: boolean;
  htmlFor?: string;
  className?: string;
}) {
  const generatedId = useId();
  const controlId = htmlFor ?? generatedId;
  const describedBy = `${controlId}-description`;

  // Associate the label with the control even when the caller does not pass an
  // explicit id, so screen readers announce it. Radix-controlled children that
  // do not forward `id` simply ignore it.
  const control =
    isValidElement<Record<string, unknown>>(children) && children.props.id === undefined
      ? cloneElement(children, {
          id: controlId,
          'aria-describedby': error || hint || description ? describedBy : undefined,
          'aria-invalid': error ? true : undefined,
        })
      : children;

  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={controlId} required={required}>
        {label}
      </Label>
      {control}
      {description ? <Hint id={describedBy}>{description}</Hint> : null}
      {error ? (
        <FieldError id={describedBy}>{error}</FieldError>
      ) : (
        <Hint id={describedBy}>{hint}</Hint>
      )}
    </div>
  );
}

export function FormGrid({
  children,
  columns = 2,
  className,
}: {
  children: ReactNode;
  columns?: 1 | 2 | 3;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid gap-4',
        columns === 1 && 'grid-cols-1',
        columns === 2 && 'grid-cols-1 sm:grid-cols-2',
        columns === 3 && 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}
