import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { textEntityKeys } from '@/shared/lib/text-keys';
import { addAllCards, addCards, removeCards } from './cards.server';
import { rememberRemovedSentence } from './removed-sentences';

export type CardsFailure = 'add' | 'remove';

// Adicionar e tirar cards. Sem atualização otimista (arquitetura §4): a tela só muda com a resposta do servidor. O envio e
// a falha são guardados por ID (frase, ou variante no "adicionar todas"), então trocar de frase não leva o aviso junto.
// Quem usa diz o que muda na própria tela (`onChanged`); o texto vai em cada chamada, porque uma tela pode juntar frases de
// vários.
export function useCards(
  onChanged: (textId: string, sentenceIds: readonly string[], inCards: boolean) => void,
  // A frase que o servidor não tem mais.
  onMissing?: () => void,
) {
  const queryClient = useQueryClient();
  const sending = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [failures, setFailures] = useState<ReadonlyMap<string, CardsFailure>>(new Map());

  // A frase cujo card já tem resposta e espera a confirmação (spec 2.1a, D3).
  const [confirming, setConfirming] = useState<{ textId: string; sentenceId: string } | null>(null);

  const forget = (key: string) =>
    setFailures((current) => {
      if (!current.has(key)) return current;
      const next = new Map(current);
      next.delete(key);
      return next;
    });

  async function send(textId: string, key: string, kind: CardsFailure, request: () => Promise<void>) {
    if (sending.current.has(key)) return;
    sending.current.add(key);
    setPending(new Set(sending.current));
    try {
      await request();
      forget(key);
      void queryClient.invalidateQueries({ queryKey: textEntityKeys.study(textId) });
      void queryClient.invalidateQueries({ queryKey: cardEntityKeys.deck });
    } catch {
      setFailures((current) => new Map(current).set(key, kind));
    } finally {
      sending.current.delete(key);
      setPending(new Set(sending.current));
    }
  }

  const remove = (textId: string, sentenceId: string, confirmed: boolean) =>
    send(textId, sentenceId, 'remove', async () => {
      const result = await removeCards({ data: { sentenceId, confirmed } });
      if (result.status === 'ok') {
        rememberRemovedSentence(sentenceId);
        onChanged(textId, [sentenceId], false);
      } else setConfirming({ textId, sentenceId });
    });

  return {
    pending,
    failures,
    // Frase que sumiu noutra aba responde `not-found`: a releitura a tira da tela.
    add: (textId: string, sentenceId: string) =>
      send(textId, sentenceId, 'add', async () => {
        const result = await addCards({ data: { sentenceId } });
        if (result.status === 'ok') onChanged(textId, [sentenceId], true);
        else onMissing?.();
      }),
    remove: (textId: string, sentenceId: string) => remove(textId, sentenceId, false),
    confirming: confirming !== null,
    cancelRemoval: () => setConfirming(null),
    confirmRemoval: () => {
      if (confirming === null) return;
      setConfirming(null);
      void remove(confirming.textId, confirming.sentenceId, true);
    },
    addAll: (textId: string, variantId: string) =>
      send(textId, variantId, 'add', async () => {
        const result = await addAllCards({ data: { variantId } });
        if (result.status === 'ok') onChanged(textId, result.sentenceIds, true);
      }),
  };
}
