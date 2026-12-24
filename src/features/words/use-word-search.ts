import { useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { useUrlField } from '@/shared/lib/use-url-field';
import { NO_WORD_FILTERS, PAGE_SIZE, parseWordSearch, type WordFilters, wordSearchParams } from './search';

export const isWordsPath = (pathname: string) => /^\/palavras(\/[^/]*)?\/?$/.test(pathname);
const readQuery = (search: Record<string, unknown>) => parseWordSearch(search).query;

// Idioma, busca, filtros, ordem e quantas mostrar moram na URL (arquitetura §4), com a palavra aberta no caminho.
export function useWordSearch() {
  const router = useRouter();
  const search = useRouterState({ select: (state) => state.location.search });
  const filters = useMemo(() => parseWordSearch(search as Record<string, unknown>), [search]);

  const write = useCallback(
    (patch: Partial<WordFilters>, to?: '/palavras') => {
      // Parte da URL de agora, não da de quando a função nasceu.
      const next = { ...parseWordSearch(router.state.location.search as Record<string, unknown>), ...patch };
      void router.navigate({ to: to ?? '.', search: wordSearchParams(next), replace: true, resetScroll: false });
    },
    [router],
  );

  const { text, inputRef, type, commit, flush, take } = useUrlField({
    term: filters.query,
    isOwnPath: isWordsPath,
    read: readQuery,
    write: (query) => write({ query, shown: PAGE_SIZE }),
  });

  const change = useCallback(
    (patch: Partial<Pick<WordFilters, 'status' | 'tag' | 'order'>>) =>
      write({ ...patch, query: take(), shown: PAGE_SIZE }),
    [take, write],
  );

  // As tags e a palavra aberta são de um idioma: trocar de idioma as larga.
  const changeLanguage = useCallback(
    (language: WordFilters['language']) => write({ language, tag: null, query: take(), shown: PAGE_SIZE }, '/palavras'),
    [take, write],
  );

  const showMore = useCallback(
    () => write({ query: take(), shown: filters.shown + PAGE_SIZE }),
    [filters.shown, take, write],
  );

  const clearAll = useCallback(() => {
    take('');
    write(NO_WORD_FILTERS);
    inputRef.current?.focus();
  }, [take, write, inputRef]);

  const clearSearch = useCallback(() => {
    commit('');
    inputRef.current?.focus();
  }, [commit, inputRef]);

  return { filters, text, inputRef, type, commit, flush, change, changeLanguage, showMore, clearAll, clearSearch };
}

export type WordSearch = ReturnType<typeof useWordSearch>;
