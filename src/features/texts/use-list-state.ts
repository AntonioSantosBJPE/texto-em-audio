import { useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ListFilters, listSearchParams, NO_FILTERS, parseListSearch } from '@/domain/text-list';

export const SEARCH_DELAY_MS = 300;

const isListPath = (pathname: string) => pathname.replace(/\/$/, '') === '/textos';

// Busca, fase, tags e ordem moram na URL (arquitetura §4); o campo de busca é estado local que chega à URL 300 ms
// depois da última tecla. Quem muda a URL por fora (menu "Textos", voltar e avançar) manda no campo, e nenhum
// timer pendente escreve por cima.
export function useListState() {
  const router = useRouter();
  const search = useRouterState({ select: (state) => state.location.search });
  const filters = useMemo(() => parseListSearch(search as Record<string, unknown>), [search]);

  const [text, setText] = useState(filters.search);
  const textRef = useRef(filters.search);
  // O termo que a URL tem (ou está prestes a ter) por obra desta tela.
  const applied = useRef(filters.search);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);

  const cancel = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  const write = useCallback(
    (patch: Partial<ListFilters>) => {
      // Parte da URL de agora, não da de quando a função nasceu: o que mudou no meio do caminho não se perde.
      const next = { ...parseListSearch(router.state.location.search as Record<string, unknown>), ...patch };
      applied.current = next.search;
      void router.navigate({ to: '/textos', search: listSearchParams(next), replace: true });
    },
    [router],
  );

  const setField = useCallback((value: string) => {
    textRef.current = value;
    setText(value);
  }, []);

  const type = useCallback(
    (value: string) => {
      setField(value);
      cancel();
      timer.current = setTimeout(() => {
        timer.current = undefined;
        if (!isListPath(router.state.location.pathname)) return;
        write({ search: textRef.current });
      }, SEARCH_DELAY_MS);
    },
    [cancel, router, setField, write],
  );

  // Aplica na hora (Enter, limpar, mudar filtro, abrir um cartão): o que está digitado vai junto.
  const commit = useCallback(
    (value: string = textRef.current) => {
      cancel();
      setField(value);
      write({ search: value });
    },
    [cancel, setField, write],
  );

  const flush = useCallback(() => {
    if (timer.current !== undefined) commit();
  }, [commit]);

  const change = useCallback(
    (patch: Partial<Pick<ListFilters, 'phase' | 'tags' | 'order'>>) => {
      cancel();
      write({ ...patch, search: textRef.current });
    },
    [cancel, write],
  );

  const clearAll = useCallback(() => {
    cancel();
    setField(NO_FILTERS.search);
    write(NO_FILTERS);
  }, [cancel, setField, write]);

  const clearSearch = useCallback(() => {
    commit('');
    inputRef.current?.focus();
  }, [commit]);

  useEffect(() => {
    const unsubscribe = router.subscribe('onBeforeNavigate', (event) => {
      const to = event.toLocation;
      if (!isListPath(to.pathname)) {
        // Saiu da lista: o timer não pode mais navegar.
        cancel();
        return;
      }
      const term = parseListSearch(to.search as Record<string, unknown>).search;
      // Nossa própria navegação (ou uma que não muda o campo): nada a fazer.
      if (term === applied.current && timer.current === undefined) return;
      cancel();
      applied.current = term;
      setField(term);
    });
    return () => {
      unsubscribe();
      cancel();
    };
  }, [router, cancel, setField]);

  // Rede de segurança: a URL ganhou um termo que não veio de nós e não há digitação pendente.
  useEffect(() => {
    if (filters.search === applied.current || timer.current !== undefined) return;
    applied.current = filters.search;
    setField(filters.search);
  }, [filters.search, setField]);

  return { filters, text, inputRef, type, commit, flush, change, clearAll, clearSearch };
}
