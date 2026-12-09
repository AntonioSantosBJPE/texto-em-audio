import type * as React from 'react';
import { cn } from '@/shared/lib/utils';

function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'inline-block rounded-[5px] border border-b-2 border-border bg-card px-1.5 py-[3px] font-mono text-[11px] leading-none font-semibold text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<'span'>) {
  return <span data-slot="kbd-group" className={cn('inline-flex items-center gap-1', className)} {...props} />;
}

export { Kbd, KbdGroup };
