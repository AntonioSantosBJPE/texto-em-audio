import type * as React from 'react';
import { cn } from '@/shared/lib/utils';

function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: o controle é associado por quem usa (htmlFor ou aninhado)
    <label
      data-slot="label"
      className={cn('text-[13px] leading-none font-semibold select-none', className)}
      {...props}
    />
  );
}

export { Label };
