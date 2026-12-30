import { Link } from '@tanstack/react-router';
import type { TextSummary } from '@/domain/texts';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { numberLabel } from '@/shared/lib/labels';
import { retryKeepingFocus } from '@/shared/lib/retry-focus';
import { useAfter } from '@/shared/lib/use-after';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

// Abaixo disto a espera não se percebe, e o aviso só piscaria.
export const CALCULATING_DELAY_MS = 300;

const BOX =
  'flex flex-wrap items-center gap-2.5 rounded-[11px] border border-border bg-card px-3.5 py-2.5 text-[13.5px] font-medium shadow-card';

// O que a ordem "Mais fáceis primeiro" tem a dizer (spec 4.8, D7, D9 e D10). A região viva fica sempre montada na lista,
// para o que entra nela ser anunciado sem interromper, inclusive o texto que já nasce pronto na troca de ordem.
export function EaseNotice({
  waiting,
  failed,
  onRetry,
  target,
}: {
  waiting: boolean;
  failed: boolean;
  onRetry: () => unknown;
  // O texto a triar quando a ordem ainda ajuda pouco.
  target: TextSummary | null;
}) {
  const late = useAfter(waiting && !failed, CALCULATING_DELAY_MS);
  const calculating = late && waiting && !failed;
  const shown = failed || calculating || target !== null;
  return (
    // Vazia, sai do fluxo (sem vão na grade) sem sair da árvore de acessibilidade.
    <div role="status" className={cn(!shown && 'sr-only')}>
      {failed ? (
        <RetryNotice className="mb-0 text-destructive">
          <span className="min-w-[190px] flex-1">Não foi possível calcular a ordem. A lista está em Recentes.</span>
          <RetryButton
            className="max-desk:h-11"
            data-retry="ease"
            onClick={(event) => void retryKeepingFocus(event.currentTarget, onRetry, '[data-retry="ease"]')}
          />
        </RetryNotice>
      ) : calculating ? (
        <div className={BOX}>
          <i
            aria-hidden
            className="size-[15px] shrink-0 animate-spin rounded-full border-2 border-border border-t-foreground motion-reduce:animate-none"
          />
          <span className="min-w-[190px] flex-1">Calculando a ordem… Por enquanto, a lista está em Recentes.</span>
        </div>
      ) : (
        target !== null && (
          <div className={cn(BOX, 'justify-between')}>
            <span className="min-w-[190px] flex-1">
              A ordem ainda ajuda pouco, porque há poucas palavras marcadas. Faça a triagem de um texto.
            </span>
            <Link
              to="/textos/$textId/vocabulario"
              params={{ textId: target.id }}
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'max-desk:h-11')}
            >
              Fazer a triagem do #{numberLabel(target.number)}
            </Link>
          </div>
        )
      )}
    </div>
  );
}
