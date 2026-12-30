import { createFileRoute } from '@tanstack/react-router';
import { freeSearch } from '@/domain/review-scope';
import { FreeError, FreePage } from '@/features/cards/free-page';
import { CardsSkeleton } from '@/shared/components/cards-skeleton';

export const Route = createFileRoute('/_authed/cards/estudo-livre')({
  staticData: { focusMode: true },
  // A fila de respostas é do aparelho: o loader roda só no navegador.
  ssr: false,
  // Os textos marcados ou o treino das frases difíceis; o resto é ignorado.
  validateSearch: freeSearch,
  loaderDeps: ({ search }) => search,
  loader: async (load) => {
    const { loadFreeDeck } = await import('@/features/cards/load-free');
    await loadFreeDeck(load);
  },
  shouldReload: false,
  gcTime: 0,
  component: FreePage,
  pendingComponent: CardsSkeleton,
  errorComponent: FreeError,
  // O esqueleto fica fora do agrupamento: em pedaço lazy, o primeiro SSR de cada processo suspende nele e o script do
  // React pode lançar no navegador (react/react#35056).
  codeSplitGroupings: [['component', 'errorComponent']],
});
