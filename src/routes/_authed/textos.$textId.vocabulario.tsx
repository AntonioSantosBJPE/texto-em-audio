import { createFileRoute } from '@tanstack/react-router';
import { TriagePage } from '@/features/triage/triage-page';
import { TriageError, TriageSkeleton } from '@/features/triage/triage-states';
import { textWordsQueryOptions, triageQueryOptions } from '@/shared/words/queries';

// O passo 4 do cadastro (spec 2.2, D16). A lista é a do momento de entrar: nada de tela antiga em cache.
export const Route = createFileRoute('/_authed/textos/$textId/vocabulario')({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.fetchQuery(triageQueryOptions(params.textId)),
      context.queryClient.fetchQuery(textWordsQueryOptions(params.textId)),
    ]),
  shouldReload: false,
  gcTime: 0,
  component: VocabularyRoute,
  pendingComponent: TriageSkeleton,
  errorComponent: TriageError,
});

function VocabularyRoute() {
  const { textId } = Route.useParams();
  const { user } = Route.useRouteContext();
  return <TriagePage textId={textId} userId={user.id} />;
}
