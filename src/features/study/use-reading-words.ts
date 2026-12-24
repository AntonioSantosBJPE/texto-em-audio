import { useQuery } from '@tanstack/react-query';
import { useRouteContext } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import type { Language } from '@/domain/settings';
import { countVocabulary } from '@/domain/words/count';
import { vocabularyOf } from '@/domain/words/ops';
import { textWordsQueryOptions } from '@/shared/words/queries';
import { useLiveWords, useWordActions } from '@/shared/words/use-words';
import { startWordDelivery } from '@/shared/words/word-delivery';
import { timesInText, tokensOf, wordsByTerm } from './reading-words';
import type { WordPick } from './word-text';

const NONE = { mark: 0, words: [] };

// As palavras do texto aberto na leitura: o que o servidor leu, com as escolhas do aparelho por cima, e a palavra cujo
// quadro está aberto.
export function useReadingWords({
  textId,
  language,
  variants,
  sentences,
}: {
  textId: string;
  language: Language;
  variants: readonly { sentences: readonly { original: string }[] }[];
  sentences: readonly { original: string }[];
}) {
  // O loader já pediu; montar não pede de novo.
  const query = useQuery({ ...textWordsQueryOptions(textId), refetchOnMount: false });
  const data = query.data?.status === 'found' ? query.data : undefined;
  // A casca liga o envio depois da primeira tela: o primeiro clique não espera por ela.
  const userId: string | undefined = useRouteContext({ strict: false, select: (context) => context.user?.id });
  useEffect(() => {
    if (userId !== undefined) startWordDelivery(userId);
  }, [userId]);
  const [pick, setPick] = useState<WordPick | null>(null);
  const read = data ?? NONE;
  const live = useLiveWords({ mark: read.mark, language, words: read.words });
  const byTerm = useMemo(() => wordsByTerm(live), [live]);
  const tokens = useMemo(() => tokensOf(sentences, language), [sentences, language]);
  const count = useMemo(() => countVocabulary(vocabularyOf(live)), [live]);
  const actions = useWordActions(language, 'reading');
  // A palavra clicada saiu do texto (editado em outra aba): o quadro some, e o aviso de uma recusa volta a ser da tela.
  const gone = pick !== null && data !== undefined && !byTerm.has(pick.term);
  useEffect(() => {
    if (!gone) return;
    setPick(null);
    // O quadro devolveria o foco à palavra, que não existe mais: vai para o botão de ouvir da tela.
    setTimeout(() => document.querySelector<HTMLElement>('[data-play], [data-listen]')?.focus());
  }, [gone]);
  return {
    // Sem as palavras (a leitura falhou) a tela é a de sempre.
    ready: data !== undefined,
    failed: data === undefined && query.isError,
    retry: () => void query.refetch(),
    language,
    pick: gone ? null : pick,
    open: setPick,
    close: () => setPick(null),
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
