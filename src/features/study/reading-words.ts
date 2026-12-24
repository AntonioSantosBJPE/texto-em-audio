import type { Language } from '@/domain/settings';
import type { WordStatus } from '@/domain/words/count';
import { sentenceKey } from '@/domain/words/count';
import { type ExtractedWord, extractWords } from '@/domain/words/extract';
import type { Word } from '@/domain/words/ops';

// Contas puras da leitura com cores (spec 2.2, D19 a D23): o servidor não manda texto marcado, o navegador separa as
// palavras e consulta o mapa termo → palavra.

const CODE: Record<WordStatus, string> = { new: 'n', learning: 'l', known: 'k', ignored: 'i' };
const STATUS_OF: Record<string, WordStatus> = { n: 'new', l: 'learning', k: 'known', i: 'ignored' };

export const tokensOf = (sentences: readonly { original: string }[], language: Language): ExtractedWord[][] =>
  sentences.map((sentence) => extractWords(sentence.original, language));

export const wordsByTerm = <T extends Word>(words: readonly T[]): ReadonlyMap<string, T> =>
  new Map(words.map((word) => [word.term, word]));

// Os status de uma frase numa cadeia curta: é o que diz se ela precisa redesenhar. "-" é a palavra sem entrada.
export const marksOf = (tokens: readonly ExtractedWord[], words: ReadonlyMap<string, Word>): string =>
  tokens
    .map((token) => {
      const word = words.get(token.term);
      return word === undefined ? '-' : CODE[word.status];
    })
    .join('');

export const statusOfMark = (mark: string | undefined): WordStatus | undefined =>
  mark === undefined ? undefined : STATUS_OF[mark];

// Vezes que o termo aparece no texto: todas as variantes, frase repetida contada uma vez (D6).
export function timesInText(
  variants: readonly { sentences: readonly { original: string }[] }[],
  language: Language,
  term: string,
): number {
  const seen = new Set<string>();
  let times = 0;
  for (const variant of variants) {
    for (const { original } of variant.sentences) {
      const key = sentenceKey(original);
      if (seen.has(key)) continue;
      seen.add(key);
      times += extractWords(original, language).filter((word) => word.term === term).length;
    }
  }
  return times;
}
