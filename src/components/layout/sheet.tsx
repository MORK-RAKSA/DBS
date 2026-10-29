import * as React from 'react';
import { cn } from '@/lib/utils';

/** Full-screen slide-over (drawer) that slides in from the right.
 *  Used by the class student roster in a modal overlay.
 *  The drawer width matches the data-view width. */
export function Sheet({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop with fade */}
      <div
        className="absolute inset-0 bg-black/30 transition-opacity"
        onClick={() => {}}
      />
      {/* Drawer — width matches the data view */}
      <div
        className={cn(
          'absolute right-0 top-0 bottom-0 flex flex-col border-l border-sidebar-border bg-sidebar shadow-2xl transition-transform',
          className,
        )}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-sidebar-border">
          <h2 className="text-sm font-semibold truncate">{children}</h2>
          <button
            className="rounded-md p-1 text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground"
            aria-label="Close"
          >
            <svg
              className="size-4"
              stroke="currentColor"
              fill="none"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
