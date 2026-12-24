import type { Language } from '../settings';
import type { VocabularyEntry, WordStatus } from './count';

export const MEANING_MAX = 200;
export const NOTE_MAX = 2000;

export type WordSource = 'triage' | 'reading' | 'words';

export type Word = {
  term: string;
  // Na forma, espelha o da base.
  status: WordStatus;
  baseTerm: string | null;
  // O da própria palavra. O que vale para um grupo é o da base; a forma guarda o seu para quando for separada.
  meaning: string;
};

// Uma escolha do usuário. A palavra é identificada por (idioma, termo), nunca por id: a base criada no otimismo ainda
// não tem um.
export type WordOp = { id: string; at: string; source: WordSource; language: Language } & (
  | { kind: 'status'; terms: string[]; status: WordStatus }
  | { kind: 'meaning' | 'note'; term: string; value: string }
  // `baseStatus` é o que o aparelho sabe da base, para a tela pintar certo antes da resposta; o servidor não o recebe.
  | { kind: 'group'; term: string; baseTerm: string; baseStatus?: WordStatus | undefined }
  | { kind: 'ungroup'; term: string }
);

function group<T extends Word>(words: Map<string, T>, op: Extract<WordOp, { kind: 'group' }>): void {
  const word = words.get(op.term);
  if (!word) return;
  // Um nível só: escolher uma forma leva à base dela. Se a base der na própria palavra, não há o que fazer.
  const baseTerm = words.get(op.baseTerm)?.baseTerm ?? op.baseTerm;
  if (baseTerm === op.term || word.baseTerm === baseTerm) return;
  const base = words.get(baseTerm);
  const status = base?.status ?? op.baseStatus ?? word.status;
  if (!base) {
    // Base criada (D10): nasce da forma, com o status dela, e não está no texto.
    const created: T = { ...word, term: baseTerm, baseTerm: null, status };
    if ('inText' in created) Object.assign(created, { inText: false });
    if ('note' in created) Object.assign(created, { note: '' });
    words.set(baseTerm, created);
  } else if (base.meaning === '' && word.meaning !== '') {
    words.set(baseTerm, { ...base, meaning: word.meaning });
  }
  for (const [term, other] of words) {
    if (term === op.term || other.baseTerm === op.term) words.set(term, { ...other, baseTerm, status });
  }
}

function apply<T extends Word>(words: Map<string, T>, op: WordOp): void {
  const unitOf = (term: string) => words.get(term)?.baseTerm ?? term;
  switch (op.kind) {
    case 'status': {
      const units = new Set(op.terms.map(unitOf));
      for (const [term, word] of words) {
        if (units.has(word.baseTerm ?? term) && word.status !== op.status) {
          words.set(term, { ...word, status: op.status });
        }
      }
      return;
    }
    case 'meaning':
    case 'note': {
      const unit = unitOf(op.term);
      const word = words.get(unit);
      // A anotação só existe no detalhe da palavra; numa lista sem ela não há o que mudar.
      if (word && (op.kind === 'meaning' || 'note' in word)) words.set(unit, { ...word, [op.kind]: op.value });
      return;
    }
    case 'group':
      group(words, op);
      return;
    case 'ungroup': {
      const word = words.get(op.term);
      if (word && word.baseTerm !== null) words.set(op.term, { ...word, baseTerm: null });
      return;
    }
  }
}

// As escolhas ainda não confirmadas por cima do que o servidor mandou, na ordem em que foram feitas. `words` são de um
// idioma só e `ops` têm de ser do mesmo; quem chama filtra. Palavra que não mudou é o mesmo objeto.
export function applyWordOps<T extends Word>(words: readonly T[], ops: readonly WordOp[]): T[] {
  const byTerm = new Map(words.map((word) => [word.term, word]));
  for (const op of ops) apply(byTerm, op);
  return [...byTerm.values()];
}

// As palavras do texto como `countVocabulary` as quer: o grupo é a base, e a base que não está no texto não conta por si.
export function vocabularyOf(words: readonly (Word & { inText: boolean })[]): VocabularyEntry[] {
  return words
    .filter((word) => word.inText)
    .map((word) => ({ group: word.baseTerm ?? word.term, status: word.status }));
}
