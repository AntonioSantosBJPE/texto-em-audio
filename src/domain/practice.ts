// Regras puras do Praticar (spec 1.7): velocidades, qual frase está tocando e para onde ir.

// D10: as cinco velocidades, da mais lenta à mais rápida.
export const PLAYBACK_RATES = [0.5, 0.75, 0.9, 1, 1.25] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export function isPlaybackRate(value: unknown): value is PlaybackRate {
  return PLAYBACK_RATES.some((rate) => rate === value);
}

// A velocidade ao lado, ou `null` no limite (`-` na mais lenta e `+` na mais rápida não fazem nada).
export function steppedRate(rate: number, direction: 1 | -1): PlaybackRate | null {
  const at = (PLAYBACK_RATES as readonly number[]).indexOf(rate);
  if (at === -1) return null;
  return PLAYBACK_RATES[at + direction] ?? null;
}

// "0,75×", "1×".
export function formatRate(rate: number): string {
  return `${String(rate).replace('.', ',')}×`;
}

export type TimedSentence = { startMs: number | null; endMs: number | null };

// Só frase com início e fim, nesta ordem, acende e pula (D11; o motor só toca trecho com fim depois do início).
export function isTimed(sentence: TimedSentence): sentence is { startMs: number; endMs: number } {
  return sentence.startMs !== null && sentence.endMs !== null && sentence.endMs > sentence.startMs;
}

// A frase que acende na posição: a última com tempo que já começou. Entre duas frases (o silêncio) a anterior segue acesa.
// `null` antes da primeira.
export function currentSentenceIndex(sentences: readonly TimedSentence[], positionMs: number): number | null {
  let found: number | null = null;
  let foundStart = Number.NEGATIVE_INFINITY;
  sentences.forEach((sentence, index) => {
    if (isTimed(sentence) && sentence.startMs <= positionMs && sentence.startMs >= foundStart) {
      found = index;
      foundStart = sentence.startMs;
    }
  });
  return found;
}

// A vizinha com tempo, pulando as sem tempo. `null` quando não há (primeira ou última).
export function neighborSentenceIndex(
  sentences: readonly TimedSentence[],
  from: number,
  direction: 1 | -1,
): number | null {
  for (let index = from + direction; index >= 0 && index < sentences.length; index += direction) {
    const candidate = sentences[index];
    if (candidate !== undefined && isTimed(candidate)) return index;
  }
  return null;
}

export function firstTimedIndex(sentences: readonly TimedSentence[]): number | null {
  const index = sentences.findIndex(isTimed);
  return index === -1 ? null : index;
}

// Parágrafos: a frase com `endsParagraph` fecha o seu. Devolve os índices de cada um.
export function paragraphsOf(sentences: readonly { endsParagraph: boolean }[]): number[][] {
  const paragraphs: number[][] = [];
  let current: number[] = [];
  sentences.forEach((sentence, index) => {
    current.push(index);
    if (sentence.endsParagraph) {
      paragraphs.push(current);
      current = [];
    }
  });
  if (current.length > 0) paragraphs.push(current);
  return paragraphs;
}

// Quantas frases estão sem tempo: o aviso de marcação parcial.
export function untimedCount(sentences: readonly TimedSentence[]): number {
  return sentences.filter((sentence) => !isTimed(sentence)).length;
}
