import { createFileRoute } from '@tanstack/react-router';
import { parseProgressSearch, progressSearchParams } from '@/domain/progress/search';
import { ProgressPage } from '@/features/progress/progress-page';
import { ProgressError, ProgressSkeleton } from '@/features/progress/progress-states';
import { progressQueryOptions } from '@/features/progress/queries';

export const Route = createFileRoute('/_authed/progresso')({
  // Período, agrupamento e tag na URL; valor inválido cai no padrão.
  validateSearch: (raw: Record<string, unknown>) => progressSearchParams(parseProgressSearch(raw)),
  // Entra com o que houver no cache; a tela relê ao montar.
  loader: ({ context, location }) =>
    context.queryClient.ensureQueryData(
      progressQueryOptions(parseProgressSearch(location.search as Record<string, unknown>).tag),
    ),
  // Trocar filtro não passa pelo loader: a tela mesma busca a tag.
  shouldReload: false,
  gcTime: 0,
  component: ProgressPage,
  pendingComponent: ProgressSkeleton,
  errorComponent: ProgressError,
  // O esqueleto e a falha vão com a tela: fora do que toda rota baixa.
  codeSplitGroupings: [['component', 'pendingComponent', 'errorComponent']],
});
