import type { ComponentProps } from 'react';
import { cn } from '@/shared/lib/utils';

// Gerado pelo CLI do shadcn e trocado por um botão nativo: o Switch do Base UI escreve um `<input style="…">` no HTML
// do servidor, e a CSP é `style-src 'self'`. Sem `disabled`: travado usa `aria-disabled`, que mantém o foco.
function Switch({
  checked,
  onCheckedChange,
  className,
  onClick,
  ...props
}: Omit<ComponentProps<'button'>, 'onChange'> & { checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="switch"
      onClick={(event) => {
        onClick?.(event);
        const locked = props['aria-disabled'] === true || props['aria-disabled'] === 'true';
        if (!locked) onCheckedChange(!checked);
      }}
      className={cn(
        'group relative h-6 w-10 shrink-0 cursor-pointer rounded-full bg-muted transition-colors after:absolute after:-inset-x-2 after:-inset-y-2.5 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring aria-checked:bg-foreground aria-[checked=false]:inset-ring-2 aria-[checked=false]:inset-ring-muted-foreground aria-disabled:cursor-not-allowed aria-disabled:opacity-55',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className="absolute top-[3px] left-[3px] size-[18px] rounded-full bg-muted-foreground shadow-card transition-transform group-aria-checked:translate-x-4 group-aria-checked:bg-background"
      />
    </button>
  );
}

export { Switch };
