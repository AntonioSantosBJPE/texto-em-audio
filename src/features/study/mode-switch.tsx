import { Link } from '@tanstack/react-router';
import type { StudyMode } from '@/domain/phase';
import { MODE_LABEL } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';

const BASE =
  'inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-[7px] px-2 font-sans text-[12.5px] font-semibold text-muted-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring desk:min-h-[38px]';
const ON = 'bg-card shadow-card';

// O seletor de modos no topo das telas de estudo (spec 1.8, D15): Desvendar, Praticar e Dominar, na mesma variante.
// Trocar de modo substitui a entrada do histórico (Voltar continua saindo para o Detalhe) e guarda a origem.
export function ModeSwitch({
  mode,
  textId,
  variante,
  className,
}: {
  mode: StudyMode;
  textId: string;
  variante: string | undefined;
  className?: string;
}) {
  return (
    <nav aria-label="Modo" className={cn('flex gap-0.5 rounded-[10px] bg-muted p-[3px]', className)}>
      <Link
        to="/textos/$textId/desvendar"
        params={{ textId }}
        search={{ variante }}
        replace
        state={true}
        aria-current={mode === 'unravel' ? 'page' : undefined}
        className={cn(
          BASE,
          mode === 'unravel' && [ON, 'text-[color-mix(in_oklab,var(--phase-desvendar)_70%,var(--foreground))]'],
        )}
      >
        {MODE_LABEL.unravel}
      </Link>
      <Link
        to="/textos/$textId/praticar"
        params={{ textId }}
        search={{ variante }}
        replace
        state={true}
        aria-current={mode === 'practice' ? 'page' : undefined}
        className={cn(
          BASE,
          mode === 'practice' && [ON, 'text-[color-mix(in_oklab,var(--phase-praticar)_70%,var(--foreground))]'],
        )}
      >
        {MODE_LABEL.practice}
      </Link>
      <Link
        to="/textos/$textId/dominar"
        params={{ textId }}
        search={{ variante }}
        replace
        state={true}
        aria-current={mode === 'dominate' ? 'page' : undefined}
        className={cn(
          BASE,
          mode === 'dominate' && [ON, 'text-[color-mix(in_oklab,var(--phase-dominar)_70%,var(--foreground))]'],
        )}
      >
        {MODE_LABEL.dominate}
      </Link>
    </nav>
  );
}
