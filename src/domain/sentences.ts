// Frase de um texto. Frase nova (ainda sem ID do servidor) não tem `id`; as operações o preservam
// para o servidor reconhecer a frase mantida (spec 1.2, "Identidade das frases").
export type SentenceDraft = {
  id?: string | undefined;
  original: string;
  endsParagraph: boolean;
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
      return parts.map((original, index) => ({ original, endsParagraph: index === parts.length - 1 }));
    });
}

// Espaço entre frases, linha em branco entre parágrafos. Dividir o resultado dá as mesmas frases.
export function joinSentences(sentences: readonly SentenceDraft[]): string {
  return sentences
    .map((sentence) => sentence.original + (sentence.endsParagraph ? '\n\n' : ' '))
    .join('')
    .trim();
}

// Junta com a anterior: fica o ID e a posição da primeira e o fim de parágrafo da segunda.
export function mergeWithPrevious<T extends SentenceDraft>(sentences: readonly T[], index: number): T[] {
  const previous = sentences[index - 1];
  const current = sentences[index];
  if (previous === undefined || current === undefined) return [...sentences];
  const merged: T = {
    ...previous,
    original: `${previous.original} ${current.original}`,
    endsParagraph: current.endsParagraph,
  };
  return [...sentences.slice(0, index - 1), merged, ...sentences.slice(index + 1)];
}

// Corta a frase em `offset` (posição no texto da frase). A primeira parte conserva o ID; a segunda é nova e herda
// o fim de parágrafo. Corte que deixaria uma parte vazia não faz nada.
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
    { ...sentence, original: first, endsParagraph: false },
    { original: second, endsParagraph: sentence.endsParagraph },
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
