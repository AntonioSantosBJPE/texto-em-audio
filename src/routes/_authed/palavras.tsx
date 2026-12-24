import { createFileRoute, Outlet, useRouteContext, useRouter } from '@tanstack/react-router';
import { parseWordSearch, wordSearchParams } from '@/features/words/search';
import { WordsPage } from '@/features/words/words-page';
import { WordsError, WordsSkeleton } from '@/features/words/words-states';
import { dictionaryQueryOptions } from '@/shared/words/queries';

export const Route = createFileRoute('/_authed/palavras')({
  // Idioma, busca, filtros, ordem e quantas mostrar na URL; valor inválido é ignorado (features/words/search).
  validateSearch: (raw: Record<string, unknown>) => wordSearchParams(parseWordSearch(raw)),
  // A URL crua segue junto da validada: o loader a lê pelo mesmo filtro.
  loaderDeps: ({ search }) => ({ language: parseWordSearch(search).language ?? undefined }),
  // Sempre o dicionário atual ao entrar: um texto salvo ou uma escolha em outra tela o mudou.
  loader: ({ context, deps }) =>
    context.queryClient.fetchQuery({ ...dictionaryQueryOptions(deps.language), staleTime: 0 }),
  // Busca, filtros e a palavra aberta não buscam o dicionário de novo.
  shouldReload: false,
  gcTime: 0,
  component: PalavrasLayout,
  pendingComponent: WordsSkeleton,
  errorComponent: PalavrasError,
  codeSplitGroupings: [['component', 'pendingComponent', 'errorComponent']],
});

function PalavrasLayout() {
  // Sem `from`: o teste monta a tela fora da árvore do app.
  const { user } = useRouteContext({ strict: false }) as { user: { id: string } };
  return (
    <WordsPage userId={user.id}>
      <Outlet />
    </WordsPage>
  );
}

function PalavrasError() {
  const router = useRouter();
  return <WordsError onRetry={() => void router.invalidate()} />;
}
