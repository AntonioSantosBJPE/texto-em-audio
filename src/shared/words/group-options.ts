import type { Language } from '@/domain/settings';
import { extractWords } from '@/domain/words/extract';
import type { Word } from '@/domain/words/ops';

// O que o "Agrupar com…" oferece, do dicionário do idioma: a sugestão sem digitar; digitando, as bases que casam e, se
// a palavra não existe, criá-la (D10).

export const MATCH_LIMIT = 6;

export type GroupChoice = { word: Word; forms: number };
export type GroupOptions = { choices: GroupChoice[]; create: string | null };

// O termo que a pessoa digitou, se for uma palavra só pela D1.
export function typedTerm(query: string, language: Language): string | null {
  const text = query.trim();
  if (text === '') return null;
  const words = extractWords(text, language);
  const [only] = words;
  return words.length === 1 && only !== undefined && only.start === 0 && only.end === text.length ? only.term : null;
}

export function groupOptions(
  words: readonly Word[],
  term: string,
  query: string,
  suggestion: string | null,
  language: Language,
): GroupOptions {
  const byTerm = new Map(words.map((word) => [word.term, word]));
  const forms = new Map<string, number>();
  for (const { baseTerm } of words) if (baseTerm !== null) forms.set(baseTerm, (forms.get(baseTerm) ?? 0) + 1);
  // Nem a própria palavra, nem as formas dela, nem a base em que ela já está.
  const current = byTerm.get(term)?.baseTerm ?? null;
  const excluded = (base: string) => base === term || base === current || byTerm.get(base)?.baseTerm === term;
  const choice = (word: Word): GroupChoice => ({ word, forms: forms.get(word.term) ?? 0 });
  // Escolher uma forma leva à base dela.
  const baseOf = (word: Word) => (word.baseTerm === null ? word : byTerm.get(word.baseTerm));

  const needle = query.trim().toLocaleLowerCase(language).replace(/[’‘ʼ]/g, "'").normalize('NFC');
  if (needle === '') {
    if (suggestion === null || excluded(suggestion)) return { choices: [], create: null };
    const found = byTerm.get(suggestion);
    const base = found === undefined ? undefined : baseOf(found);
    if (found === undefined) return { choices: [], create: suggestion };
    return { choices: base === undefined || excluded(base.term) ? [] : [choice(base)], create: null };
  }

  const found = new Map<string, Word>();
  const ranked = words
    .filter((word) => word.term.includes(needle))
    .sort(
      (a, b) =>
        Number(b.term === needle) - Number(a.term === needle) ||
        Number(b.term.startsWith(needle)) - Number(a.term.startsWith(needle)) ||
        a.term.localeCompare(b.term, language),
    );
  for (const word of ranked) {
    const base = baseOf(word);
    if (base !== undefined && !excluded(base.term)) found.set(base.term, base);
    if (found.size === MATCH_LIMIT) break;
  }
  const typed = typedTerm(query, language);
  return {
    choices: [...found.values()].map(choice),
    create: typed !== null && typed !== term && !byTerm.has(typed) ? typed : null,
  };
}
