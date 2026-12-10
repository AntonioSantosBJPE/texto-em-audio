import type * as React from 'react';
import { cn } from '@/shared/lib/utils';

// .ta do protótipo: Literata, borda e fundo do cartão.
function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'block w-full resize-y rounded-xl border border-border bg-card px-4 py-3.5 font-read text-base leading-[1.75] text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
