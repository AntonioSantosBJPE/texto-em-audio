import { createFileRoute } from '@tanstack/react-router';
import { parseScope, scopeParams } from '@/domain/review-scope';
import { CardsPage } from '@/features/cards/cards-page';
import { CardsError } from '@/features/cards/cards-states';
import { CardsSkeleton } from '@/shared/components/cards-skeleton';

export const Route = createFileRoute('/_authed/cards/')({
  // A fila de respostas é do aparelho: o loader roda só no navegador, também ao abrir a página direto (o servidor manda o
  // esqueleto).
  ssr: false,
  // O escopo na URL; valor inválido é ignorado (domain/review-scope).
  validateSearch: (raw: Record<string, unknown>) => scopeParams(parseScope(raw)),
  loader: async (load) => {
    const { loadReviewDeck } = await import('@/features/cards/load-review');
    // Sem `location`: entrar nos Cards joga fora a sessão guardada.
    await loadReviewDeck({ context: load.context, preload: load.preload });
  },
  // Trocar de escopo não relê o baralho.
  shouldReload: false,
  gcTime: 0,
  component: CardsPage,
  pendingComponent: CardsSkeleton,
  errorComponent: CardsError,
  // O esqueleto fica fora do agrupamento: em pedaço lazy, o primeiro SSR de cada processo suspende nele e o script do
  // React pode lançar no navegador (react/react#35056).
  codeSplitGroupings: [['component', 'errorComponent']],
});
