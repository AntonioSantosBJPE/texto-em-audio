import { createFileRoute, useLoaderData, useRouter } from '@tanstack/react-router';
import { listSearchParams, parseListSearch } from '@/domain/text-list';
import { searchQueryOptions, searchTermKey, textsQueryOptions } from '@/features/texts/queries';
import { TextList } from '@/features/texts/text-list';
import { TextListError, TextListSkeleton } from '@/features/texts/text-states';
import type { VocabularyRead } from '@/features/texts/use-vocabulary';
import { vocabularyByTextQueryOptions } from '@/shared/words/queries';
import { journalMark } from '@/shared/words/word-journal';

export const Route = createFileRoute('/_authed/textos/')({
  // Busca, fase, tags e ordem na URL; valor inválido é ignorado (domain/text-list).
  validateSearch: (raw: Record<string, unknown>) => listSearchParams(parseListSearch(raw)),
  // Sempre a lista atual ao entrar: outro cadastro ou outra aba pode ter mudado depois do cache. Com ?busca= na
  // URL, o resultado dela vem junto, e o SSR já entrega a lista filtrada. Falha da busca não derruba a tela: ela
  // mostra o próprio erro. O vocabulário só é esperado quando a ordem depende dele (spec 4.8, D9), e a falha também
  // não derruba a tela.
  loader: async ({ context, location }) => {
    const { search, order } = parseListSearch(location.search as Record<string, unknown>);
    const term = searchTermKey(search);
    const vocabulary = vocabularyByTextQueryOptions();
    const mark = journalMark();
    const [, , vocabularyRead] = await Promise.all([
      context.queryClient.fetchQuery({ ...textsQueryOptions(), staleTime: 0 }),
      term === ''
        ? undefined
        : context.queryClient.fetchQuery({ ...searchQueryOptions(term), staleTime: 0 }).catch(() => undefined),
      order === 'easiest'
        ? context.queryClient.fetchQuery({ ...vocabulary, staleTime: 0 }).then(
            (): VocabularyRead => ({
              at: context.queryClient.getQueryState(vocabulary.queryKey)?.dataUpdatedAt ?? 0,
              mark,
            }),
            () => undefined,
          )
        : undefined,
    ]);
    // O que foi lido, para a tela decidir se lê de novo ao montar.
    return { vocabularyRead };
  },
  // Mudar a busca ou os filtros não busca a lista de novo: só entrar na tela ou invalidar.
  shouldReload: false,
  gcTime: 0,
  component: ListPage,
  pendingComponent: TextListSkeleton,
  errorComponent: ListError,
});

function ListPage() {
  // Sem `Route.useLoaderData`: os testes montam a rota pelas opções, com outro id.
  const data = useLoaderData({ strict: false }) as { vocabularyRead?: VocabularyRead | undefined } | undefined;
  return <TextList vocabularyRead={data?.vocabularyRead} />;
}

function ListError() {
  const router = useRouter();
  return <TextListError onRetry={() => router.invalidate()} />;
}
