import { useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { type ListFilters, listSearchParams, NO_FILTERS, parseListSearch } from '@/domain/text-list';
import { useUrlField } from '@/shared/lib/use-url-field';

const isListPath = (pathname: string) => pathname.replace(/\/$/, '') === '/textos';
const readTerm = (search: Record<string, unknown>) => parseListSearch(search).search;

// Busca, fase, tags e ordem moram na URL (arquitetura §4); o campo de busca é o `useUrlField`.
export function useListState() {
  const router = useRouter();
  const search = useRouterState({ select: (state) => state.location.search });
  const filters = useMemo(() => parseListSearch(search as Record<string, unknown>), [search]);

  const write = useCallback(
    (patch: Partial<ListFilters>) => {
      // Parte da URL de agora, não da de quando a função nasceu: o que mudou no meio do caminho não se perde.
      const next = { ...parseListSearch(router.state.location.search as Record<string, unknown>), ...patch };
      void router.navigate({ to: '/textos', search: listSearchParams(next), replace: true });
    },
    [router],
  );

  const field = useUrlField({
    term: filters.search,
    isOwnPath: isListPath,
    read: readTerm,
    write: (term) => write({ search: term }),
  });
  const { text, inputRef, type, commit, flush, take } = field;

  const change = useCallback(
    (patch: Partial<Pick<ListFilters, 'phase' | 'tags' | 'order'>>) => write({ ...patch, search: take() }),
    [take, write],
  );

  const clearAll = useCallback(() => {
    take(NO_FILTERS.search);
    write(NO_FILTERS);
  }, [take, write]);

  const clearSearch = useCallback(() => {
    commit('');
    inputRef.current?.focus();
  }, [commit, inputRef]);

  return { filters, text, inputRef, type, commit, flush, change, clearAll, clearSearch };
}
