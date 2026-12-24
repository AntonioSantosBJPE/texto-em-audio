import { createContext, useContext } from 'react';
import type { Language } from '@/domain/settings';
import type { DictionaryWord } from './word-list';

// As palavras vivas do idioma da tela, da lista para a palavra aberta ao lado.
export type WordsView = { language: Language; words: readonly DictionaryWord[] };

export const WordsContext = createContext<WordsView | null>(null);

export function useWordsView(): WordsView {
  const view = useContext(WordsContext);
  if (view === null) throw new Error('A palavra só abre dentro da tela Palavras');
  return view;
}
