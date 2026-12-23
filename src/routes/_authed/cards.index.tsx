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
  loader: async ({ context }) => {
    // Limite ou tipo mudado em Ajustes e ainda indo: a fila se lê depois de gravado.
    const [{ loadReviewDeck }, { waitForLeavingSaves }] = await Promise.all([
      import('@/features/cards/load-review'),
      import('@/features/settings/pending-saves'),
    ]);
    await waitForLeavingSaves();
    await loadReviewDeck(context.queryClient, context.user.id);
  },
  // Trocar de escopo não relê o baralho.
  shouldReload: false,
  gcTime: 0,
  component: CardsPage,
  pendingComponent: CardsSkeleton,
  errorComponent: CardsError,
  // O esqueleto vai com a tela: fora do que toda rota baixa (o roteador já adianta os pedaços do menu).
  codeSplitGroupings: [['component', 'pendingComponent', 'errorComponent']],
});
