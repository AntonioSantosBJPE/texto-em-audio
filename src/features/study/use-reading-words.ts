import { useMemo } from 'react';
import type { Language } from '@/domain/settings';
import { countVocabulary } from '@/domain/words/count';
import { vocabularyOf, type Word } from '@/domain/words/ops';
import { useLiveWords, useWordActions } from '@/shared/words/use-words';
import { timesInText, tokensOf, wordsByTerm } from './reading-words';

// O que a leitura precisa saber das palavras de um texto: o que o servidor leu e quando (a marca do diário da fila).
export type TextWords = { mark: number; words: readonly (Word & { inText: boolean; texts: number })[] };

const NONE: TextWords = { mark: 0, words: [] };

export function useReadingWords({
  data,
  language,
  variants,
  sentences,
}: {
  data: TextWords | undefined;
  language: Language;
  variants: readonly { sentences: readonly { original: string }[] }[];
  sentences: readonly { original: string }[];
}) {
  const read = data ?? NONE;
  const live = useLiveWords({ mark: read.mark, language, words: read.words });
  const byTerm = useMemo(() => wordsByTerm(live), [live]);
  const tokens = useMemo(() => tokensOf(sentences, language), [sentences, language]);
  const count = useMemo(() => countVocabulary(vocabularyOf(live)), [live]);
  const actions = useWordActions(language, 'reading');
  return {
    // Sem as palavras (a leitura falhou) a tela é a de sempre.
    ready: data !== undefined,
    byTerm,
    tokens,
    count,
    actions,
    // O quadro mostra a forma clicada e a unidade dela (a base, quando é forma).
    entry(term: string) {
      const word = byTerm.get(term);
      if (word === undefined) return null;
      const unit = word.baseTerm === null ? word : (byTerm.get(word.baseTerm) ?? word);
      return { word, unit, times: timesInText(variants, language, term), texts: word.texts };
    },
  };
}
