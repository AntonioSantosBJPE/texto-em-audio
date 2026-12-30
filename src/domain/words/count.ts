import type { Word } from './ops';

export type WordStatus = 'new' | 'learning' | 'known' | 'ignored';

export type VocabularyEntry = {
  // Identidade do grupo: a da palavra base, ou a da própria palavra quando não está agrupada.
  group: string;
  // O status do grupo, que é o da base (D9); o que a forma tinha antes não interessa.
  status: WordStatus;
};

export type VocabularyCount = {
  known: number;
  learning: number;
  new: number;
  ignored: number;
  // Novas, aprendendo e conhecidas: as ignoradas ficam fora, como na porcentagem.
  total: number;
  // Arredondada para baixo; null quando não há palavra que conte (a tela mostra "—").
  percent: number | null;
};

export type VocabularyTotals = Pick<VocabularyCount, 'known' | 'learning' | 'new'>;
// Os totais de um texto, contados no banco (spec 4.8, D1): um grupo conta um e as ignoradas não vêm.
export type TextVocabulary = VocabularyTotals & { textId: string };

// A conta da D12 a partir dos totais por status: a porcentagem é uma só no app inteiro.
export function countFromTotals(totals: VocabularyTotals & { ignored?: number }): VocabularyCount {
  const { known, learning, ignored = 0 } = totals;
  const total = known + learning + totals.new;
  const percent = total === 0 ? null : Math.floor((known * 100) / total);
  return { known, learning, new: totals.new, ignored, total, percent };
}

// D12. Entradas já resolvidas (grupo e status da base) e podem repetir o grupo: forma e base contam uma vez.
export function countVocabulary(entries: Iterable<VocabularyEntry>): VocabularyCount {
  const counts = { known: 0, learning: 0, new: 0, ignored: 0 };
  const seen = new Set<string>();
  for (const { group, status } of entries) {
    if (seen.has(group)) continue;
    seen.add(group);
    counts[status] += 1;
  }
  return countFromTotals(counts);
}

// Quando duas frases são a mesma (D6): espaços, forma Unicode e apóstrofo não distinguem; maiúsculas e pontuação sim.
export function sentenceKey(sentence: string): string {
  return sentence.normalize('NFC').replace(/[’‘ʼ]/g, "'").replace(/\s+/g, ' ').trim();
}

// Frases de um texto, juntando todas as variantes.
export function countDistinctSentences(sentences: Iterable<string>): number {
  const keys = new Set<string>();
  for (const sentence of sentences) {
    const key = sentenceKey(sentence);
    if (key !== '') keys.add(key);
  }
  return keys.size;
}

// As palavras do texto como `countVocabulary` as quer: o grupo é a base, e a base que não está no texto não conta por si.
export function vocabularyOf(words: readonly (Word & { inText: boolean })[]): VocabularyEntry[] {
  return words
    .filter((word) => word.inText)
    .map((word) => ({ group: word.baseTerm ?? word.term, status: word.status }));
}
