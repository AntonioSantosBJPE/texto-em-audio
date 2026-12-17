import { cn } from '@/shared/lib/utils';

// O <progress> nativo com as classes da barra: a largura vem do `value`, sem `style` (a CSP o barra) e sem variável CSS, e
// por isso também sai certo no HTML do servidor.
export function ProgressBar({
  value,
  max,
  className,
  'aria-label': ariaLabel,
  'aria-hidden': ariaHidden,
}: {
  value: number;
  max: number;
  className?: string;
  'aria-label'?: string;
  'aria-hidden'?: boolean;
}) {
  return (
    <progress
      aria-label={ariaLabel}
      aria-hidden={ariaHidden}
      max={max}
      value={value}
      className={cn(
        'h-1.5 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-foreground [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-foreground',
        className,
      )}
    />
  );
}
