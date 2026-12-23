import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { StudyTextResult } from '@/domain/study';
import { studyKeys } from './queries';
import { addAllCards, addCards, removeCards } from './study.server';

export type CardsFailure = 'add' | 'remove';

// Adicionar e tirar cards. Sem atualização otimista (arquitetura §4): a tela só muda com a resposta do servidor. O envio e
// a falha são guardados por ID (frase, ou variante no "adicionar todas"), então trocar de frase não leva o aviso junto.
export function useCards(textId: string) {
  const queryClient = useQueryClient();
  const sending = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [failures, setFailures] = useState<ReadonlyMap<string, CardsFailure>>(new Map());

  const forget = (key: string) =>
    setFailures((current) => {
      if (!current.has(key)) return current;
      const next = new Map(current);
      next.delete(key);
      return next;
    });

  // Muda só as frases desta chamada (uma resposta atrasada não desfaz as outras) e relê o texto; a releitura cancela uma
  // mais antiga que esteja no ar.
  function apply(sentenceIds: readonly string[], inCards: boolean) {
    const changed = new Set(sentenceIds);
    queryClient.setQueryData<StudyTextResult>(studyKeys.text(textId), (data) =>
      data?.status !== 'found'
        ? data
        : {
            ...data,
            text: {
              ...data.text,
              variants: data.text.variants.map((variant) => ({
                ...variant,
                sentences: variant.sentences.map((item) => (changed.has(item.id) ? { ...item, inCards } : item)),
              })),
            },
          },
    );
  }

  async function send(key: string, kind: CardsFailure, request: () => Promise<void>) {
    if (sending.current.has(key)) return;
    sending.current.add(key);
    setPending(new Set(sending.current));
    try {
      await request();
      forget(key);
      void queryClient.invalidateQueries({ queryKey: studyKeys.text(textId) });
    } catch {
      setFailures((current) => new Map(current).set(key, kind));
    } finally {
      sending.current.delete(key);
      setPending(new Set(sending.current));
    }
  }

  return {
    pending,
    failures,
    // Frase que sumiu noutra aba responde `not-found`: sem aviso, a releitura a tira da tela.
    add: (sentenceId: string) =>
      send(sentenceId, 'add', async () => {
        const result = await addCards({ data: { sentenceId } });
        if (result.status === 'ok') apply([sentenceId], true);
      }),
    remove: (sentenceId: string) =>
      send(sentenceId, 'remove', async () => {
        const result = await removeCards({ data: { sentenceId } });
        // Com resposta, a frase só sai confirmada (o diálogo é do lote 4b).
        if (result.status === 'ok') apply([sentenceId], false);
      }),
    addAll: (variantId: string) =>
      send(variantId, 'add', async () => {
        const result = await addAllCards({ data: { variantId } });
        if (result.status === 'ok') apply(result.sentenceIds, true);
      }),
  };
}
