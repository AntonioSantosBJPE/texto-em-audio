import { createFileRoute } from '@tanstack/react-router';
import { DominatePage } from '@/features/study/dominate-page';
import { studyTextQueryOptions } from '@/features/study/queries';
import { dominateSearch } from '@/features/study/schemas';
import { UnravelError, UnravelSkeleton } from '@/features/study/unravel-states';

export const Route = createFileRoute('/_authed/textos/$textId/dominar')({
  validateSearch: dominateSearch,
  // Tela de estudo: a casca tira menu, barra e mini-player.
  staticData: { focusMode: true },
  // Como o Praticar: abrir busca a versão atual do texto; trocar variante ou o valor da repetição muda só a URL.
  loader: ({ context, params }) =>
    context.queryClient.fetchQuery({ ...studyTextQueryOptions(params.textId), staleTime: 0 }),
  shouldReload: false,
  gcTime: 0,
  component: DominateRoute,
  pendingComponent: UnravelSkeleton,
  errorComponent: UnravelError,
});

function DominateRoute() {
  const { textId } = Route.useParams();
  const { variante, repetir, minutos } = Route.useSearch();
  return <DominatePage textId={textId} variante={variante} repetir={repetir} minutos={minutos} />;
}
