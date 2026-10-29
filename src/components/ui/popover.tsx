import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { DialogLayerContext } from './dialog';
import { cn } from '@/lib/utils';

/** A picker inside a modal owns focus until it closes, including in WKWebView. */
export function Popover(props: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  const insideDialog = React.useContext(DialogLayerContext);
  return <PopoverPrimitive.Root modal={insideDialog} {...props} />;
}
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverContent = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'start', sideOffset = 4, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      className={cn('z-[80] outline-none', className)}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = 'PopoverContent';
