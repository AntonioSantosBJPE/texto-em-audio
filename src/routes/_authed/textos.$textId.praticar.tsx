import { createFileRoute } from '@tanstack/react-router';
import { PracticePage } from '@/features/study/practice-page';
import { studyTextQueryOptions } from '@/features/study/queries';
import { practiceSearch } from '@/features/study/schemas';
import { UnravelError, UnravelSkeleton } from '@/features/study/unravel-states';

export const Route = createFileRoute('/_authed/textos/$textId/praticar')({
  validateSearch: practiceSearch,
  // Tela de estudo: a casca tira menu, barra e mini-player.
  staticData: { focusMode: true },
  // Abrir a tela busca a versão atual do texto, como o Desvendar; sem `gcTime: 0` o roteador reaproveitaria a tela antiga.
  loader: ({ context, params }) =>
    context.queryClient.fetchQuery({ ...studyTextQueryOptions(params.textId), staleTime: 0 }),
  // Trocar de variante muda só a URL: não busca de novo. Entrar na tela ou invalidar (Tentar de novo) busca.
  shouldReload: false,
  gcTime: 0,
  component: PracticeRoute,
  pendingComponent: UnravelSkeleton,
  errorComponent: UnravelError,
});

function PracticeRoute() {
  const { textId } = Route.useParams();
  const { variante } = Route.useSearch();
  return <PracticePage textId={textId} variante={variante} />;
}
