// Frase de um texto. Frase nova (ainda sem ID do servidor) não tem `id`; as operações o preservam
// para o servidor reconhecer a frase mantida (spec 1.2, "Identidade das frases").
export type SentenceDraft = {
  id?: string | undefined;
  original: string;
  endsParagraph: boolean;
  // Tradução em uma linha e nota com quebras; vazias quando não há nada.
  translation: string;
  note: string;
  // Tempos no áudio da variante (spec 1.5): os dois preenchidos ou os dois vazios.
  startMs: number | null;
  endMs: number | null;
};

// Em francês o espaço (às vezes não separável) antes de » é normal: "« Non. » Puis" corta depois do ».
const TERMINATOR = /[.!?…]+(?:\s*»)?["”’')\]»]*(?=\s|$)/gu;
const STARTS_LOWERCASE = /^["“‘'(¿¡]*\p{Ll}/u;
const ABBREVIATIONS = new Set(['Mr', 'Mrs', 'Ms', 'Dr', 'Prof', 'St', 'Jr', 'Sr', 'vs', 'etc']);
const LAST_WORD_BEFORE_DOT = /(?:^|[\s("“‘'¿¡])(\p{L}+)\.$/u;

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

// "I" fica fora das iniciais: "So do I. He left." termina a frase; "J. K. Hill" não. Letra maiúscula sozinha
// em outros casos ("Plan B. Then…") é tratada como inicial e não corta: o ajuste é à mão.
function isInitial(word: string): boolean {
  return word.length === 1 && word !== 'I' && word === word.toUpperCase() && word !== word.toLowerCase();
}

function shouldKeepTogether(head: string, rest: string): boolean {
  if (/^\d+\.$/.test(head)) return true;
  if (!/(?<![.!?…])\.$/u.test(head)) return false;
  const word = LAST_WORD_BEFORE_DOT.exec(head)?.[1];
  if (word === undefined) return false;
  if (ABBREVIATIONS.has(word) || isInitial(word)) return true;
  return word === 'No' && /^\d/.test(rest);
}

function splitLine(line: string): string[] {
  const parts: string[] = [];
  let from = 0;
  for (const match of line.matchAll(TERMINATOR)) {
    const end = match.index + match[0].length;
    const head = line.slice(from, end).trim();
    const rest = line.slice(end).trim();
    if (rest === '' || STARTS_LOWERCASE.test(rest) || shouldKeepTogether(head, rest)) continue;
    parts.push(head);
    from = end;
  }
  const tail = line.slice(from).trim();
  if (tail !== '') parts.push(tail);
  return parts;
}

// Toda quebra de linha encerra a frase e o parágrafo. Frases novas: sem ID.
export function divideText(text: string): SentenceDraft[] {
  return text
    .split(/[\r\n]+/)
    .map(squash)
    .filter((line) => line !== '')
    .flatMap((line) => {
      const parts = splitLine(line);
      return parts.map((original, index) => ({
        original,
        endsParagraph: index === parts.length - 1,
        translation: '',
        note: '',
        startMs: null,
        endMs: null,
      }));
    });
}

// Espaço entre frases, linha em branco entre parágrafos. Dividir o resultado dá as mesmas frases.
export function joinSentences(sentences: readonly SentenceDraft[]): string {
  return sentences
    .map((sentence) => sentence.original + (sentence.endsParagraph ? '\n\n' : ' '))
    .join('')
    .trim();
}

// Une dois campos opcionais: o vazio some, sem deixar separador sobrando.
const joinFilled = (parts: readonly string[], separator: string) =>
  parts.filter((part) => part.trim() !== '').join(separator);

// Junta com a anterior: fica o ID e a posição da primeira e o fim de parágrafo da segunda. A tradução une com
// espaço e a nota com quebra de linha. O tempo vai do início da primeira ao fim da segunda; se uma delas não tem
// tempo, a frase unida fica sem.
export function mergeWithPrevious<T extends SentenceDraft>(sentences: readonly T[], index: number): T[] {
  const previous = sentences[index - 1];
  const current = sentences[index];
  if (previous === undefined || current === undefined) return [...sentences];
  const bothMarked =
    previous.startMs !== null && previous.endMs !== null && current.startMs !== null && current.endMs !== null;
  const merged: T = {
    ...previous,
    startMs: bothMarked ? previous.startMs : null,
    endMs: bothMarked ? current.endMs : null,
    original: `${previous.original} ${current.original}`,
    translation: joinFilled([previous.translation, current.translation], ' '),
    note: joinFilled([previous.note, current.note], '\n'),
    endsParagraph: current.endsParagraph,
  };
  return [...sentences.slice(0, index - 1), merged, ...sentences.slice(index + 1)];
}

// Corta a frase em `offset` (posição no texto da frase). A primeira parte conserva o ID, a tradução e a nota; a
// segunda é nova, sem tradução nem nota, e herda o fim de parágrafo. As duas partes ficam sem tempo; as outras frases
// não mudam. Corte que deixaria uma parte vazia não faz nada.
export function splitSentence<T extends SentenceDraft>(
  sentences: readonly T[],
  index: number,
  offset: number,
): SentenceDraft[] {
  const sentence = sentences[index];
  if (sentence === undefined) return [...sentences];
  const first = sentence.original.slice(0, offset).trim();
  const second = sentence.original.slice(offset).trim();
  if (first === '' || second === '') return [...sentences];
  return [
    ...sentences.slice(0, index),
    { ...sentence, original: first, endsParagraph: false, startMs: null, endMs: null },
    { original: second, endsParagraph: sentence.endsParagraph, translation: '', note: '', startMs: null, endMs: null },
    ...sentences.slice(index + 1),
  ];
}

// Texto em branco não vale: a frase fica como estava.
export function editSentence<T extends SentenceDraft>(sentences: readonly T[], index: number, text: string): T[] {
  const sentence = sentences[index];
  const original = squash(text);
  if (sentence === undefined || original === '') return [...sentences];
  return sentences.map((item, position) => (position === index ? { ...item, original } : item));
}

// Apagar a última do parágrafo passa o fim de parágrafo para a anterior.
export function removeSentence<T extends SentenceDraft>(sentences: readonly T[], index: number): T[] {
  const sentence = sentences[index];
  if (sentence === undefined) return [...sentences];
  const rest = sentences.filter((_, position) => position !== index);
  const previous = rest[index - 1];
  if (sentence.endsParagraph && previous !== undefined) {
    rest[index - 1] = { ...previous, endsParagraph: true };
  }
  return rest;
}

// ---- Distribuir a tradução completa nas frases vazias ----

export type DistributeSentence = { original: string; endsParagraph: boolean; translation: string };
export type DistributeFill = { index: number; text: string };

// Parágrafo (1 a contar do começo) que não bateu: quantas frases tem na variante e quantas na tradução.
export type SkippedParagraph = { paragraph: number; sentences: number; translated: number };

export type DistributeResult =
  | { kind: 'paragraphs'; skipped: SkippedParagraph[] }
  | { kind: 'total' }
  | { kind: 'none'; sentences: number; translated: number };

export type Distribution = { fills: DistributeFill[]; result: DistributeResult };

// Índices das frases de cada parágrafo. Sobra sem fim de parágrafo no fim da lista conta como parágrafo.
function paragraphsOf(items: readonly { endsParagraph: boolean }[]): number[][] {
  const paragraphs: number[][] = [];
  let current: number[] = [];
  items.forEach((item, index) => {
    current.push(index);
    if (item.endsParagraph) {
      paragraphs.push(current);
      current = [];
    }
  });
  if (current.length > 0) paragraphs.push(current);
  return paragraphs;
}

// Divide a tradução completa com as mesmas regras do texto e alinha com as frases da variante:
// 1. mesmo número de parágrafos: um a um, só nos parágrafos com a mesma quantidade de frases;
// 2. senão, mesmo total de frases: na ordem;
// 3. senão, não preenche nada.
// Só frase de tradução vazia recebe texto; a já traduzida ocupa o lugar no alinhamento.
export function distributeTranslation(sentences: readonly DistributeSentence[], fullTranslation: string): Distribution {
  const translated = divideText(fullTranslation);
  const fillAt = (index: number, source: number): DistributeFill[] => {
    const target = sentences[index];
    const text = translated[source]?.original;
    return target !== undefined && text !== undefined && target.translation.trim() === '' ? [{ index, text }] : [];
  };
  const mine = paragraphsOf(sentences);
  const theirs = paragraphsOf(translated);
  if (mine.length === theirs.length) {
    const fills: DistributeFill[] = [];
    const skipped: SkippedParagraph[] = [];
    mine.forEach((indexes, position) => {
      const sources = theirs[position] ?? [];
      if (indexes.length !== sources.length) {
        skipped.push({ paragraph: position + 1, sentences: indexes.length, translated: sources.length });
        return;
      }
      indexes.forEach((index, offset) => {
        fills.push(...fillAt(index, sources[offset] ?? -1));
      });
    });
    return { fills, result: { kind: 'paragraphs', skipped } };
  }
  if (sentences.length === translated.length) {
    return { fills: sentences.flatMap((_, index) => fillAt(index, index)), result: { kind: 'total' } };
  }
  return { fills: [], result: { kind: 'none', sentences: sentences.length, translated: translated.length } };
}
