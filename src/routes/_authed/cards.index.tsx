import { createFileRoute } from '@tanstack/react-router';
import { CardsPage } from '@/features/cards/cards-page';
import { CardsError } from '@/features/cards/cards-states';
import { CardsSkeleton } from '@/shared/components/cards-skeleton';

export const Route = createFileRoute('/_authed/cards/')({
  // A fila de respostas é do aparelho: o loader roda só no navegador, também ao abrir a página direto (o servidor manda o
  // esqueleto).
  ssr: false,
  loader: async ({ context }) => {
    const { loadReviewDeck } = await import('@/features/cards/load-review');
    await loadReviewDeck(context.queryClient, context.user.id);
  },
  gcTime: 0,
  component: CardsPage,
  pendingComponent: CardsSkeleton,
  errorComponent: CardsError,
  // O esqueleto vai com a tela: fora do que toda rota baixa (o roteador já adianta os pedaços do menu).
  codeSplitGroupings: [['component', 'pendingComponent', 'errorComponent']],
});
