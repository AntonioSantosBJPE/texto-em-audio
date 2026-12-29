import { createFileRoute, useRouter } from '@tanstack/react-router';
import { listSearchParams, parseListSearch } from '@/domain/text-list';
import { searchQueryOptions, searchTermKey, textsQueryOptions } from '@/features/texts/queries';
import { TextList } from '@/features/texts/text-list';
import { TextListError, TextListSkeleton } from '@/features/texts/text-states';
import { vocabularyByTextQueryOptions } from '@/shared/words/queries';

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
    await Promise.all([
      context.queryClient.fetchQuery({ ...textsQueryOptions(), staleTime: 0 }),
      term === ''
        ? undefined
        : context.queryClient.fetchQuery({ ...searchQueryOptions(term), staleTime: 0 }).catch(() => undefined),
      order === 'easiest'
        ? context.queryClient.fetchQuery({ ...vocabularyByTextQueryOptions(), staleTime: 0 }).catch(() => undefined)
        : undefined,
    ]);
  },
  // Mudar a busca ou os filtros não busca a lista de novo: só entrar na tela ou invalidar.
  shouldReload: false,
  gcTime: 0,
  component: TextList,
  pendingComponent: TextListSkeleton,
  errorComponent: ListError,
});

function ListError() {
  const router = useRouter();
  return <TextListError onRetry={() => router.invalidate()} />;
}
