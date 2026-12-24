import { useEffect, useMemo } from 'react';
import type { Language } from '@/domain/settings';
import { countVocabulary, type VocabularyCount, vocabularyOf } from '@/domain/words/count';
import { useTextWords } from '@/shared/words/use-words';
import { WordNotices } from '@/shared/words/word-notices';

type Props = { textId: string; language: Language; userId: string; onCount: (count: VocabularyCount) => void };

// A parte viva do vocabulário do Detalhe: a fila do aparelho e os avisos dela. O cartão é do `VocabularySlot`, que já o
// desenha antes deste arquivo chegar; aqui ele não é trocado, para o foco e a posição ficarem onde estão.
export function VocabularyBlock({ textId, language, userId, onCount }: Props) {
  const { words } = useTextWords(textId, language, userId);
  const count = useMemo(() => countVocabulary(vocabularyOf(words)), [words]);
  useEffect(() => onCount(count), [count, onCount]);
  // "Marcar restantes" e "Deixar para depois" saem da triagem antes da resposta: a recusa é dita aqui (D28).
  return (
    <div className="mb-2 empty:hidden">
      <WordNotices />
    </div>
  );
}
