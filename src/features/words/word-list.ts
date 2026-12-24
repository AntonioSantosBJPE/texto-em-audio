import type { Language } from '@/domain/settings';
import { countVocabulary, type VocabularyCount } from '@/domain/words/count';
import type { Word } from '@/domain/words/ops';
import type { WordFilters } from './search';

// A lista de Palavras (spec 2.2, D24 e D25), montada no navegador sobre o idioma inteiro.

export type DictionaryWord = Word & {
  // Na base, do grupo todo (distintos); na forma, só dela.
  texts: number;
  sentences: number;
  createdAt: Date | string;
  // Índices em `tags` do dicionário.
  tags: readonly number[];
};

export type WordRow = DictionaryWord & {
  // Quantas formas estão sob ela.
  forms: number;
  // Termo, significado e formas sem acento: o que a busca compara.
  haystack: string;
};

export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘ʼ]/g, "'").toLowerCase().replace(/\s+/g, ' ').trim();
}

// As bases e as palavras sem grupo; a forma entra na linha da base, para a busca dela achar a base.
export function wordRows(words: readonly DictionaryWord[]): WordRow[] {
  const forms = new Map<string, string[]>();
  for (const word of words) {
    if (word.baseTerm === null) continue;
    const list = forms.get(word.baseTerm);
    if (list === undefined) forms.set(word.baseTerm, [word.term]);
    else list.push(word.term);
  }
  const rows: WordRow[] = [];
  for (const word of words) {
    if (word.baseTerm !== null) continue;
    const under = forms.get(word.term) ?? [];
    // Separador que a busca não digita: um trecho não casa atravessando duas partes.
    const haystack = [word.term, word.meaning, ...under].map(foldText).join('\n');
    rows.push({ ...word, forms: under.length, haystack });
  }
  return rows;
}

// As contagens do idioma inteiro: o resumo e as etiquetas não mudam com a busca. Forma e base contam uma vez.
export function wordCounts(rows: readonly WordRow[]): VocabularyCount & { all: number } {
  const count = countVocabulary(rows.map((row) => ({ group: row.term, status: row.status })));
  return { ...count, all: count.total + count.ignored };
}

const time = (value: Date | string) => new Date(value).getTime();

function comparator(order: WordFilters['order'], language: Language): (a: WordRow, b: WordRow) => number {
  const collator = new Intl.Collator(language);
  const byTerm = (a: WordRow, b: WordRow) => collator.compare(a.term, b.term);
  if (order === 'alphabetical') return byTerm;
  if (order === 'recent') return (a, b) => time(b.createdAt) - time(a.createdAt) || byTerm(a, b);
  return (a, b) => b.texts - a.texts || b.sentences - a.sentences || byTerm(a, b);
}

// Busca, status, tag e ordem. A tag que o dicionário não tem é ignorada, como o resto da URL inválida.
export function filterWords(
  rows: readonly WordRow[],
  filters: Pick<WordFilters, 'query' | 'status' | 'tag' | 'order'>,
  language: Language,
  tags: readonly string[],
): WordRow[] {
  const query = foldText(filters.query);
  const tag = filters.tag === null ? -1 : tags.indexOf(filters.tag);
  return rows
    .filter(
      (row) =>
        (filters.status === null || row.status === filters.status) &&
        (tag === -1 || row.tags.includes(tag)) &&
        (query === '' || row.haystack.includes(query)),
    )
    .sort(comparator(filters.order, language));
}
