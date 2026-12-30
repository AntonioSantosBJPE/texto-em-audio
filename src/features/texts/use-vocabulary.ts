import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { vocabularyByTextId } from '@/domain/text-list';
import { wordKeys } from '@/shared/lib/word-keys';
import { vocabularyByTextQueryOptions } from '@/shared/words/queries';
import { journalMark } from '@/shared/words/word-journal';
import { getWordQueue } from '@/shared/words/word-queue';

// O que o loader leu: quando (`dataUpdatedAt`) e o número do diário da fila antes de pedir.
export type VocabularyRead = { at: number; mark: number };

// O vocabulário de cada texto, à parte da lista (spec 4.8, D8). `keepPreviousData`: apagar um texto remove as consultas
// de palavras, e a lista aberta não pode perder os números (nem a ordem) enquanto relê.
export function useVocabulary({
  easiest,
  readByLoader,
}: {
  easiest: boolean;
  readByLoader: VocabularyRead | undefined;
}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    ...vocabularyByTextQueryOptions(),
    placeholderData: keepPreviousData,
    // O que o loader acabou de ler não se lê de novo ao montar, a menos que tenha envelhecido até aqui: outra leitura,
    // uma invalidação, ou uma entrega da fila sem tela nenhuma ouvindo.
    refetchOnMount: (cached) =>
      readByLoader === undefined ||
      cached.state.dataUpdatedAt !== readByLoader.at ||
      cached.state.isInvalidated ||
      journalMark() !== readByLoader.mark,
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

  const { refetch, isError } = query;

  // Escolher a ordem depois de uma falha tenta de novo antes de anunciá-la. Decidido já na renderização, para a falha
  // antiga não piscar na região viva.
  const [choice, setChoice] = useState({ easiest, checking: false });
  if (choice.easiest !== easiest) setChoice({ easiest, checking: easiest && isError });
  const { checking } = choice;
  useEffect(() => {
    if (checking) void refetch().finally(() => setChoice((current) => ({ ...current, checking: false })));
  }, [checking, refetch]);

  // Durante o "Tentar de novo" a consulta volta a pendente, e o aviso com o botão não pode sair.
  const [retrying, setRetrying] = useState(false);
  const retry = () => {
    setRetrying(true);
    return refetch().finally(() => setRetrying(false));
  };

  const vocabulary = useMemo(
    () => (query.data === undefined ? undefined : vocabularyByTextId(query.data)),
    [query.data],
  );
  // Tudo sai do estado da consulta: sem falha nem pedido em curso, não há como ficar calculando.
  const failed = vocabulary === undefined && !checking && (isError || retrying);

  return { vocabulary, failed, retry };
}
