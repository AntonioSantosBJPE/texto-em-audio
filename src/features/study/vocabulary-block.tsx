import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import type { Language } from '@/domain/settings';
import { countVocabulary, type VocabularyCount, vocabularyOf } from '@/domain/words/count';
import type { Word } from '@/domain/words/ops';
import { textWordsQueryOptions } from '@/shared/words/queries';
import { useLiveWords } from '@/shared/words/use-words';
import { startWordDelivery } from '@/shared/words/word-delivery';
import { WordNotices } from '@/shared/words/word-notices';

const EMPTY: readonly (Word & { inText: boolean })[] = [];

type Props = { textId: string; language: Language; userId: string; onCount: (count: VocabularyCount) => void };

// A parte viva do vocabulário do Detalhe: a fila do aparelho e os avisos dela. O cartão é do `VocabularySlot`, que já o
// desenha antes deste arquivo chegar; aqui ele não é trocado, para o foco e a posição ficarem onde estão.
export function VocabularyBlock({ textId, language, userId, onCount }: Props) {
  // Liga o envio: sem a conta na fila, o que ainda espera não apareceria nos números.
  useEffect(() => {
    startWordDelivery(userId);
  }, [userId]);
  // O loader da rota já buscou a versão atual; uma entrega da fila a invalida e busca de novo.
  const query = useQuery({ ...textWordsQueryOptions(textId), refetchOnMount: false });
  const data = query.data?.status === 'found' ? query.data : undefined;
  const words = useLiveWords({ mark: data?.mark ?? 0, language, words: data?.words ?? EMPTY });
  const count = useMemo(() => countVocabulary(vocabularyOf(words)), [words]);
  useEffect(() => onCount(count), [count, onCount]);
  // "Marcar restantes" e "Deixar para depois" saem da triagem antes da resposta: a recusa é dita aqui (D28).
  return (
    <div className="mb-2 empty:hidden">
      <WordNotices />
    </div>
  );
}
