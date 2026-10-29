import * as React from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        'flex h-10 w-full rounded-lg border border-input/70 bg-card px-3 py-1 text-sm text-foreground scheme-light dark:scheme-dark shadow-none transition-all duration-150 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground hover:border-primary/40 hover:shadow-[0_0_0_3px_var(--tw-shadow-color,rgb(124_108_240/0.08))] focus:border-primary focus:outline-none focus-visible:border-primary disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[80px] w-full rounded-lg border border-input/70 bg-card px-3 py-2 text-sm shadow-none transition-all duration-150 placeholder:text-muted-foreground hover:border-primary/40 focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

const Label = React.forwardRef<
  React.ComponentRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> & { required?: boolean }
>(({ className, required, children, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn(
      'text-sm font-medium leading-none text-foreground peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
      className,
    )}
    {...props}
  >
    {children}
    {required ? <span className="ml-1 text-destructive">*</span> : null}
  </LabelPrimitive.Root>
));
Label.displayName = 'Label';

const FieldError = ({ children, id }: { children?: React.ReactNode; id?: string }) =>
  children ? (
    <p id={id} className="text-xs font-medium text-destructive" role="alert">
      {children}
    </p>
  ) : null;

const Hint = ({ children, id }: { children?: React.ReactNode; id?: string }) =>
  children ? (
    <p id={id} className="text-xs text-muted-foreground">
      {children}
    </p>
  ) : null;

export { Input, Textarea, Label, FieldError, Hint };
