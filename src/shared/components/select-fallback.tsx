import { ChevronDown } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { cn } from '@/shared/lib/utils';

const noSubscription = () => () => undefined;

// `false` no servidor e na hidratação; `true` depois, só no navegador.
export function useIsClient(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

// O Select do Base UI escreve um `style` inline no input escondido que ele manda no HTML do servidor, e o CSP do app
// (`style-src 'self'`) barra atributo de estilo vindo do HTML (no cliente, o React aplica pelo CSSOM e passa).
// Por isso o Select só nasce no navegador; até lá a página mostra este botão, igual ao gatilho, com o valor já salvo.
export function SelectFallback({
  label,
  ariaLabel,
  className,
}: {
  label: string;
  ariaLabel: string;
  className?: string | undefined;
}) {
  return (
    <button
      type="button"
      disabled
      aria-label={ariaLabel}
      className={cn(
        'flex h-9 w-fit items-center justify-between gap-2 rounded-[9px] border border-border bg-background py-0 pr-2.5 pl-3 text-[13.5px] font-semibold whitespace-nowrap text-foreground disabled:cursor-wait',
        className,
      )}
    >
      {label}
      <ChevronDown aria-hidden className="pointer-events-none size-4 text-muted-foreground" />
    </button>
  );
}
