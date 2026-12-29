import { createFileRoute } from '@tanstack/react-router';
import { parseScope, scopeParams } from '@/domain/review-scope';
import { HardPage } from '@/features/cards/hard-page';
import { HardError, HardSkeleton } from '@/features/cards/hard-states';

export const Route = createFileRoute('/_authed/cards/dificeis')({
  // O mesmo filtro de Cards na URL; valor inválido é ignorado (domain/review-scope).
  validateSearch: (raw: Record<string, unknown>) => scopeParams(parseScope(raw)),
  // Trocar de filtro não relê a lista; voltar à tela lê de novo.
  loader: async (load) => {
    const { loadHard } = await import('@/features/cards/load-hard');
    await loadHard(load);
  },
  shouldReload: false,
  gcTime: 0,
  component: HardPage,
  pendingComponent: HardSkeleton,
  errorComponent: HardError,
  codeSplitGroupings: [['component', 'pendingComponent', 'errorComponent']],
});
