import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FormStep {
  id: string;
  title: string;
  description?: string;
}

/**
 * Animated multi-step form shell.
 *
 * Long forms are split into steps so the user is not overwhelmed. Steps cross-
 * fade and slide; the progress bar shows which step is active and lets the user
 * jump back to a completed step.
 */
export function StepFormShell({
  steps,
  activeIndex,
  stepErrors = [],
  showSummary = true,
  onStepChange,
  children,
  footer,
}: {
  steps: FormStep[];
  activeIndex: number;
  stepErrors?: string[][];
  showSummary?: boolean;
  maxIndex?: number;
  onStepChange: (index: number) => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-5">
      <nav
        aria-label="Form steps"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin"
      >
        {steps.map((step, index) => {
          const state = index < activeIndex ? 'done' : index === activeIndex ? 'active' : 'todo';
          return (
            <div key={step.id} className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onStepChange(index)}
                aria-current={state === 'active' ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-xs font-medium transition-all duration-200 cursor-pointer',
                  state === 'active' && 'bg-primary text-primary-foreground shadow-sm',
                  state === 'done' && 'text-primary hover:bg-primary/10',
                  state === 'todo' && 'text-muted-foreground hover:bg-muted/60',
                  (stepErrors[index]?.length ?? 0) > 0 &&
                    'ring-2 ring-destructive text-destructive bg-destructive/5',
                )}
              >
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold transition-colors',
                    state === 'active' && 'bg-primary-foreground/20',
                    state === 'done' && 'bg-primary/15',
                    state === 'todo' && 'bg-muted',
                  )}
                >
                  {stepErrors[index]?.length ? (
                    <AlertCircle className="size-3.5" />
                  ) : state === 'done' ? (
                    <Check className="size-3.5" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="whitespace-nowrap">{step.title}</span>
              </button>
              {index < steps.length - 1 ? (
                <span
                  className={cn(
                    'h-px w-4 shrink-0 transition-colors',
                    index < activeIndex ? 'bg-primary/40' : 'bg-border',
                  )}
                />
              ) : null}
            </div>
          );
        })}
      </nav>

      <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-all duration-300 ease-out"
          style={{ width: `${((activeIndex + 1) / steps.length) * 100}%` }}
        />
      </div>

      {showSummary && stepErrors.some((errors) => errors.length > 0) ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
        >
          <p className="font-semibold text-destructive">{t('validation.stepSummary')}</p>
          <ul className="mt-2 space-y-2">
            {stepErrors.map((errors, index) =>
              errors.length ? (
                <li key={steps[index]?.id}>
                  <button
                    type="button"
                    onClick={() => onStepChange(index)}
                    className="text-left text-destructive underline underline-offset-2"
                  >
                    {t('validation.stepNumber', { number: index + 1, title: steps[index]?.title })}
                  </button>
                  <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
                    {errors.map((message, i) => (
                      <li key={i}>{message}</li>
                    ))}
                  </ul>
                </li>
              ) : null,
            )}
          </ul>
        </div>
      ) : null}
      <div key={steps[activeIndex]?.id} className="animate-page">
        {children}
      </div>

      {footer}
    </div>
  );
}

/** Step body: title + description + fields, animated in. */
export function StepBody({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold leading-relaxed">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}
