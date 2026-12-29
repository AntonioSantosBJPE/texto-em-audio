import { createFileRoute } from '@tanstack/react-router';
import { parseScope, scopeParams } from '@/domain/review-scope';
import { FreeError, FreePage } from '@/features/cards/free-page';
import { CardsSkeleton } from '@/shared/components/cards-skeleton';

export const Route = createFileRoute('/_authed/cards/estudo-livre')({
  staticData: { focusMode: true },
  // A fila de respostas é do aparelho: o loader roda só no navegador.
  ssr: false,
  // Os textos marcados, por número; o resto é ignorado.
  validateSearch: (raw: Record<string, unknown>) => scopeParams(parseScope({ textos: raw.textos })),
  loaderDeps: ({ search }) => ({ textos: search.textos }),
  loader: async (load) => {
    const { loadFreeDeck } = await import('@/features/cards/load-free');
    await loadFreeDeck(load);
  },
  shouldReload: false,
  gcTime: 0,
  component: FreePage,
  pendingComponent: CardsSkeleton,
  errorComponent: FreeError,
  codeSplitGroupings: [['component', 'pendingComponent', 'errorComponent']],
});
