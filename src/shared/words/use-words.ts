import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Language } from '@/domain/settings';
import type { WordStatus } from '@/domain/words/count';
import { applyWordOps, type Word, type WordOp, type WordSource } from '@/domain/words/ops';
import { newId } from '@/shared/lib/id';
import { wordKeys } from '@/shared/lib/word-keys';
import { textWordsQueryOptions } from './queries';
import { startWordDelivery } from './word-delivery';
import { EMPTY_WORD_VIEW, getWordQueue, type WordQueueView } from './word-queue';

const noopSubscribe = () => () => undefined;
// No servidor e na hidratação não há fila: o HTML sai igual e a escolha pendente entra em seguida.
const emptyView = () => EMPTY_WORD_VIEW;

function useWordView(): WordQueueView {
  const queue = getWordQueue();
  return useSyncExternalStore(queue?.subscribeView ?? noopSubscribe, queue?.getView ?? emptyView, emptyView);
}

// O que ainda espera o servidor.
export function usePendingWords(): readonly WordOp[] {
  return useWordView().pending;
}

// As palavras como o usuário as deixou: o que o servidor mandou, o que ele confirmou depois de `mark` e o que ainda
// espera. Também manda reler quando uma escolha sai da fila.
export function useLiveWords<T extends Word>({
  mark,
  language,
  words,
}: {
  mark: number;
  language: Language;
  words: readonly T[];
}): T[] {
  const { delivered, pending } = useWordView();
  const queryClient = useQueryClient();
  useEffect(
    () => getWordQueue()?.onSettled(() => void queryClient.invalidateQueries({ queryKey: wordKeys.all })),
    [queryClient],
  );
  return useMemo(() => {
    const ops = [...delivered.filter((entry) => entry.seq > mark).map((entry) => entry.op), ...pending];
    return applyWordOps(
      words,
      ops.filter((op) => op.language === language),
    );
  }, [delivered, pending, mark, language, words]);
}

const NO_TEXT_WORDS = { mark: 0, words: [] };

// As palavras de um texto aberto: o que o loader leu, com as escolhas do aparelho por cima. Liga o envio: sem a conta na
// fila, o que ainda espera não apareceria.
export function useTextWords(textId: string, language: Language, userId: string | undefined) {
  useEffect(() => {
    if (userId !== undefined) startWordDelivery(userId);
  }, [userId]);
  // O loader já pediu a versão atual; montar não pede de novo, e uma entrega da fila a invalida.
  const query = useQuery({ ...textWordsQueryOptions(textId), refetchOnMount: false });
  const data = query.data?.status === 'found' ? query.data : undefined;
  const words = useLiveWords({ mark: (data ?? NO_TEXT_WORDS).mark, language, words: (data ?? NO_TEXT_WORDS).words });
  return { query, data, words };
}

type OpBody = WordOp extends infer Op
  ? Op extends WordOp
    ? Omit<Op, 'id' | 'at' | 'source' | 'language'>
    : never
  : never;

// As escolhas de uma tela. Todas devolvem `false` quando não há conta na fila (a tela não chamou o envio).
export function useWordActions(language: Language, source: WordSource) {
  return useMemo(() => {
    const add = (body: OpBody) =>
      getWordQueue()?.add({ ...body, id: newId(), at: new Date().toISOString(), source, language } as WordOp) ?? false;
    return {
      setStatus: (terms: string | string[], status: WordStatus) =>
        add({ kind: 'status', terms: typeof terms === 'string' ? [terms] : terms, status }),
      setMeaning: (term: string, value: string) => add({ kind: 'meaning', term, value }),
      setNote: (term: string, value: string) => add({ kind: 'note', term, value }),
      group: (term: string, baseTerm: string, baseStatus?: WordStatus) =>
        add({ kind: 'group', term, baseTerm, baseStatus }),
      ungroup: (term: string) => add({ kind: 'ungroup', term }),
    };
  }, [language, source]);
}

export function useWordFailures(): { failures: readonly WordOp[]; dismiss: () => void } {
  const { failures } = useWordView();
  return useMemo(() => ({ failures, dismiss: () => getWordQueue()?.dismissFailures() }), [failures]);
}
