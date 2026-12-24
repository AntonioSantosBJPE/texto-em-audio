import type { Language } from '../settings';

export type ExtractedWord = {
  // Identidade da palavra (D1): minúscula, NFC, apóstrofo e hífen retos.
  term: string;
  // Posições e trecho no texto original, sem normalização: é o que a leitura pinta.
  start: number;
  end: number;
  surface: string;
};

// Acima disto não é palavra: a extração ignora, e a base digitada e o que chega do aparelho são recusados. Um termo
// sem limite estoura o índice único do banco.
export const TERM_MAX = 64;
export const TERM_TOO_LONG = `A palavra tem no máximo ${TERM_MAX} caracteres.`;

// Letras (com os acentos soltos do texto decomposto) e algarismos, ligados por apóstrofo ou hífen no meio. O hífen
// invisível (U+00AD) também liga e some do termo.
const TOKEN = /[\p{L}\p{M}\p{N}]+(?:['’‘ʼ\-‐‑\u00ad][\p{L}\p{M}\p{N}]+)*/gu;

// O que tem letras mas não é palavra: endereço da web, e-mail, @usuário, domínio solto ("example.com/a") e sigla com
// pontos ("U.S.", "e.g."). Os `(?<!…)` fazem o e-mail e o domínio serem tentados só no começo do pedaço; sem eles um
// pedaço enorme sem espaço custaria tempo quadrático.
const NOT_WORDS =
  /[a-z][a-z0-9+.-]*:\/\/\S+|(?<![\p{L}\p{N}])www\.\S+|(?<![\p{L}\p{M}\p{N}._+-])[\p{L}\p{M}\p{N}._+-]*@[\p{L}\p{M}\p{N}_.-]+|(?<![\p{L}\p{M}\p{N}.-])(?:[\p{L}\p{M}\p{N}-]+\.)+(?:com|org|net|edu|gov|io|br|es|pt|uk|app|dev|info)(?![\p{L}\p{M}\p{N}])(?:\/\S*)?|(?<![\p{L}\p{M}\p{N}])(?:\p{L}\.){2,}/gu;
// Peneira barata: a maioria das frases não tem nada disso.
const MAY_HAVE_NOT_WORDS = /[@.:][^\s]/;

const STARTS_WITH_LETTER = /^\p{L}/u;
const DIGIT = /\p{N}/u;

// A forma em que um trecho é a palavra (D1).
export function normalizeTerm(surface: string, language: Language): string {
  return surface
    .toLocaleLowerCase(language)
    .normalize('NFC')
    .replace(/[’‘ʼ]/g, "'")
    .replace(/[‐‑]/g, '-')
    .replace(/\u00ad/g, '');
}

export function extractWords(sentence: string, language: Language): ExtractedWord[] {
  // Trocar por espaços do mesmo tamanho mantém as posições.
  const readable = MAY_HAVE_NOT_WORDS.test(sentence)
    ? sentence.replace(NOT_WORDS, (match) => ' '.repeat(match.length))
    : sentence;
  const words: ExtractedWord[] = [];
  for (const match of readable.matchAll(TOKEN)) {
    const surface = match[0];
    if (DIGIT.test(surface) || !STARTS_WITH_LETTER.test(surface)) continue;
    const term = normalizeTerm(surface, language);
    if (term.length > TERM_MAX) continue;
    words.push({ term, start: match.index, end: match.index + surface.length, surface });
  }
  return words;
}
