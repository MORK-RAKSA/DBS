import * as React from 'react';
import { cn } from '@/lib/utils';

/** Slide in with smooth animation. */
export function AnimatedSlide({
  className,
  children,
  style,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('relative overflow-hidden transition-all duration-300 ease-out', className)}
      style={style}
      {...props}
    >
      {children}
    </div>
  );
}
