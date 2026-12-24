import { useQueryClient } from '@tanstack/react-query';
import type { StudyTextResult } from '@/domain/study';
import { useCards } from '@/shared/cards/use-cards';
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
