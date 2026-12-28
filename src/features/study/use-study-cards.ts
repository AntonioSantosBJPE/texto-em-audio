import { useQueryClient } from '@tanstack/react-query';
import type { StudySentence, StudyTextResult } from '@/domain/study';
import { type CardsFailure, useCards } from '@/shared/cards/use-cards';
import { studyKeys } from './queries';

// Os cards das telas de um texto: a resposta muda só as frases daquela chamada (uma atrasada não desfaz as outras); a
// releitura que o envio pede em seguida cancela uma mais antiga que esteja no ar.
export function useStudyCards(textId: string) {
  const queryClient = useQueryClient();
  const cards = useCards((changedText, sentenceIds, inCards) => {
    const changed = new Set(sentenceIds);
    queryClient.setQueryData<StudyTextResult>(studyKeys.text(changedText), (data) =>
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
  });
  return {
    ...cards,
    add: (sentenceId: string) => cards.add(textId, sentenceId),
    remove: (sentenceId: string) => cards.remove(textId, sentenceId),
    addAll: (variantId: string) => cards.addAll(textId, variantId),
  };
}

// Os cards de uma frase, para o quadro da palavra (spec 4.7, D6): só adiciona.
export type SentenceCards = { inCards: boolean; busy: boolean; failure: CardsFailure | null; add: () => void };

export function sentenceCards(cards: ReturnType<typeof useStudyCards>, sentence: StudySentence): SentenceCards {
  return {
    inCards: sentence.inCards,
    busy: cards.pending.has(sentence.id),
    failure: cards.failures.get(sentence.id) ?? null,
    add: () => void cards.add(sentence.id),
  };
}
