import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { vocabularyByTextId } from '@/domain/text-list';
import { wordKeys } from '@/shared/lib/word-keys';
import { vocabularyByTextQueryOptions } from '@/shared/words/queries';
import { getWordQueue } from '@/shared/words/word-queue';

// O vocabulário de cada texto, à parte da lista (spec 4.8, D8). `keepPreviousData`: apagar um texto remove as consultas
// de palavras, e a lista aberta não pode perder os números (nem a ordem) enquanto relê.
export function useVocabulary({ easiest, readByLoader }: { easiest: boolean; readByLoader: number | undefined }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    ...vocabularyByTextQueryOptions(),
    placeholderData: keepPreviousData,
    // O que o loader acabou de ler não se lê de novo ao montar.
    refetchOnMount: (cached) => readByLoader === undefined || cached.state.dataUpdatedAt !== readByLoader,
  });

  // Uma escolha deixou a fila com a lista aberta (D11). O cancelamento é para a primeira leitura, que ainda não tem
  // dados: sem ele o Query a reaproveitaria, e ela pode ter saído antes da gravação.
  useEffect(
    () =>
      getWordQueue()?.onSettled(() => {
        const filter = { queryKey: wordKeys.byText() };
        void queryClient.cancelQueries(filter).then(() => queryClient.invalidateQueries(filter));
      }),
    [queryClient],
  );

  // Escolher a ordem depois de uma falha tenta de novo antes de anunciá-la: só contam as falhas a partir da escolha.
  const [choice, setChoice] = useState({ easiest, failuresBefore: 0 });
  if (choice.easiest !== easiest) setChoice({ easiest, failuresBefore: easiest ? query.errorUpdateCount : 0 });
  const { refetch, data, isFetching } = query;
  const retryOnChoice = choice.failuresBefore > 0 && data === undefined && !isFetching;
  const retried = useRef(choice);
  useEffect(() => {
    if (retried.current === choice) return;
    retried.current = choice;
    if (retryOnChoice) void refetch();
  }, [choice, retryOnChoice, refetch]);

  // `errorUpdateCount` segura o aviso durante o "Tentar de novo". Só depois de montar: o servidor não o manda, e a
  // hidratação precisa sair igual.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const vocabulary = useMemo(
    () => (query.data === undefined ? undefined : vocabularyByTextId(query.data)),
    [query.data],
  );
  const failed =
    vocabulary === undefined && query.errorUpdateCount > choice.failuresBefore && (mounted || query.isError);

  return { vocabulary, failed, retry: () => query.refetch() };
}
