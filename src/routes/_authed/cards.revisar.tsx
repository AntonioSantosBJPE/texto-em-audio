import { createFileRoute } from '@tanstack/react-router';
import { parseScope, scopeParams } from '@/domain/review-scope';
import { ReviewError, ReviewPage } from '@/features/cards/review-page';
import { CardsSkeleton } from '@/shared/components/cards-skeleton';

export const Route = createFileRoute('/_authed/cards/revisar')({
  staticData: { focusMode: true },
  // A fila de respostas é do aparelho: o loader roda só no navegador, também ao abrir a página direto (o servidor manda o
  // esqueleto).
  ssr: false,
  // O escopo na URL; valor inválido é ignorado (domain/review-scope).
  validateSearch: (raw: Record<string, unknown>) => scopeParams(parseScope(raw)),
  // Sem o envio das respostas carregado não há sessão: a falha aparece com "Tentar de novo".
  loader: async (load) => {
    const { loadReviewDeck } = await import('@/features/cards/load-review');
    await loadReviewDeck(load);
  },
  // Voltar à tela lê de novo; a sessão aberta não é recarregada por baixo.
  shouldReload: false,
  gcTime: 0,
  component: ReviewPage,
  pendingComponent: CardsSkeleton,
  errorComponent: ReviewError,
  // O esqueleto fica fora do agrupamento: em pedaço lazy, o primeiro SSR de cada processo suspende nele e o script do
  // React pode lançar no navegador (react/react#35056).
  codeSplitGroupings: [['component', 'errorComponent']],
});
