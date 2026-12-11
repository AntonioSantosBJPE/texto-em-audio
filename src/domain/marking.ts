// Marcação das frases no áudio (spec 1.5), em ms inteiros. Funções puras: a tela e o motor só chamam estas.
// Frase marcada é a que tem os dois tempos; o fim de uma é o início da seguinte, e só a primeira (ou a que vem
// depois de um buraco) tem início próprio.

export const MIN_SENTENCE_MS = 200;
export const ADJUST_STEP_MS = 100;

export type Timed = { startMs: number | null; endMs: number | null };
type Marked = { startMs: number; endMs: number };

export const isMarked = <T extends Timed>(sentence: T): sentence is T & Marked =>
  sentence.startMs !== null && sentence.endMs !== null;

export const markedCount = (sentences: readonly Timed[]) => sentences.filter(isMarked).length;

// "Faltam N".
export const missingCount = (sentences: readonly Timed[]) => sentences.length - markedCount(sentences);

// Buraco: frases sem tempo seguidas. `fromMs` é o fim da marcada anterior (ou 0) e `toMs` o início da marcada seguinte
// (ou a duração do áudio).
export type Gap = { first: number; last: number; fromMs: number; toMs: number };

// O buraco da frase atual: o da primeira frase sem tempo.
export function currentGap(sentences: readonly Timed[], durationMs: number): Gap | null {
  const first = sentences.findIndex((sentence) => !isMarked(sentence));
  if (first === -1) return null;
  let last = first;
  while (sentences[last + 1] !== undefined && !isMarked(sentences[last + 1] as Timed)) last += 1;
  const before = sentences[first - 1];
  const after = sentences[last + 1];
  return {
    first,
    last,
    fromMs: before !== undefined && isMarked(before) ? before.endMs : 0,
    toMs: after !== undefined && isMarked(after) ? after.startMs : durationMs,
  };
}

export type MarkInput = {
  // Posição do áudio no instante em que o botão desceu.
  positionMs: number;
  // Atraso do dedo, em tempo real: a 0,75× o áudio anda menos nesse tempo.
  offsetMs: number;
  rate: number;
  durationMs: number;
};

export type MarkResult<T extends Timed> = {
  sentences: T[];
  // Frases marcadas nesta sessão, da mais antiga à mais nova (para o Desfazer).
  undo: number[];
  changed: boolean;
  // A frase marcada fechou o buraco: o áudio pausa.
  closed: boolean;
  index: number;
};

const unchanged = <T extends Timed>(sentences: readonly T[], undo: readonly number[], index = -1): MarkResult<T> => ({
  sentences: [...sentences],
  undo: [...undo],
  changed: false,
  closed: false,
  index,
});

function writeMark<T extends Timed>(
  sentences: readonly T[],
  undo: readonly number[],
  gap: Gap,
  endMs: number,
): MarkResult<T> {
  const next = sentences.map((sentence, index) =>
    index === gap.first ? { ...sentence, startMs: gap.fromMs, endMs } : sentence,
  );
  return {
    sentences: next,
    undo: [...undo, gap.first],
    changed: true,
    closed: gap.first === gap.last,
    index: gap.first,
  };
}

// Marca o fim da frase atual em `posição − desconto × velocidade`. Toque que não cabe (menos de 0,2 s na frase, ou sem
// espaço para as que faltam no buraco) não faz nada, o que também segura o toque duplo. A última frase do buraco termina
// no toque, limitada ao fim do buraco; o espaço que sobra até a próxima marcada fica sem frase.
export function markNext<T extends Timed>(
  sentences: readonly T[],
  undo: readonly number[],
  input: MarkInput,
): MarkResult<T> {
  const gap = currentGap(sentences, input.durationMs);
  if (gap === null) return unchanged(sentences, undo);
  const remaining = gap.last - gap.first;
  const tap = Math.round(input.positionMs - input.offsetMs * input.rate);
  // A última frase do buraco também termina no toque (corta a vinheta do fim); só passa do limite se o toque passar.
  const endMs = remaining === 0 ? Math.min(tap, gap.toMs) : tap;
  const fits = endMs - gap.fromMs >= MIN_SENTENCE_MS && endMs <= gap.toMs - MIN_SENTENCE_MS * remaining;
  return fits ? writeMark(sentences, undo, gap, endMs) : unchanged(sentences, undo, gap.first);
}

// O áudio chegou ao limite do buraco: se falta só a última frase, ela fecha sozinha. Faltando duas ou mais, nada é
// inventado (a tela avisa quantas faltam).
export function closeAtLimit<T extends Timed>(
  sentences: readonly T[],
  undo: readonly number[],
  durationMs: number,
): MarkResult<T> {
  const gap = currentGap(sentences, durationMs);
  if (gap === null || gap.first !== gap.last || gap.toMs - gap.fromMs < MIN_SENTENCE_MS) {
    return unchanged(sentences, undo, gap?.first);
  }
  return writeMark(sentences, undo, gap, gap.toMs);
}

export type UndoResult<T extends Timed> = {
  sentences: T[];
  undo: number[];
  // A frase atual depois de desfazer e onde o áudio volta: o início dela.
  index: number;
  seekMs: number;
};

// Apaga a última marca feita agora; sem nenhuma, a da última frase marcada. `null` quando não há o que desfazer.
export function undoMark<T extends Timed>(
  sentences: readonly T[],
  undo: readonly number[],
  durationMs: number,
): UndoResult<T> | null {
  const stack = [...undo];
  let target: number | undefined;
  while (stack.length > 0 && target === undefined) {
    const candidate = stack.pop();
    const sentence = candidate === undefined ? undefined : sentences[candidate];
    if (candidate !== undefined && sentence !== undefined && isMarked(sentence)) target = candidate;
  }
  if (target === undefined) {
    const lastMarked = sentences.findLastIndex(isMarked);
    if (lastMarked === -1) return null;
    target = lastMarked;
  }
  const next = sentences.map((sentence, index) =>
    index === target ? { ...sentence, startMs: null, endMs: null } : sentence,
  );
  const gap = currentGap(next, durationMs);
  return { sentences: next, undo: stack, index: gap?.first ?? 0, seekMs: gap?.fromMs ?? 0 };
}

// Recomeçar: apaga as marcas da variante.
export function restart<T extends Timed>(sentences: readonly T[]): T[] {
  return sentences.map((sentence) => ({ ...sentence, startMs: null, endMs: null }));
}

// ---- Ajuste fino ----

export type AdjustResult<T extends Timed> = { sentences: T[]; changed: boolean };

const same = <T extends Timed>(sentences: readonly T[]): AdjustResult<T> => ({
  sentences: [...sentences],
  changed: false,
});

// Quantas frases sem tempo vêm logo depois de `index` e onde o espaço delas termina.
function holeAfter(sentences: readonly Timed[], index: number, durationMs: number) {
  let count = 0;
  while (sentences[index + 1 + count] !== undefined && !isMarked(sentences[index + 1 + count] as Timed)) count += 1;
  const after = sentences[index + 1 + count];
  return { count, limitMs: after !== undefined && isMarked(after) ? after.startMs : durationMs };
}

// O início só se ajusta na primeira frase ou depois de um espaço, nunca encostado no fim da anterior.
export function isStartAdjustable(sentences: readonly Timed[], index: number): boolean {
  const sentence = sentences[index];
  if (sentence === undefined || !isMarked(sentence)) return false;
  const previous = sentences[index - 1];
  return index === 0 || previous === undefined || !isMarked(previous) || previous.endMs !== sentence.startMs;
}

// Move o fim. Se a seguinte está marcada e encostada, o início dela anda junto; se há frases sem tempo depois, sobra
// o mínimo para cada uma. Nunca menos de 0,2 s numa frase, nunca sobreposição, nunca além da duração.
export function adjustEnd<T extends Timed>(
  sentences: readonly T[],
  index: number,
  deltaMs: number,
  durationMs: number,
): AdjustResult<T> {
  const sentence = sentences[index];
  if (sentence === undefined || !isMarked(sentence)) return same(sentences);
  const endMs = sentence.endMs + deltaMs;
  if (endMs - sentence.startMs < MIN_SENTENCE_MS) return same(sentences);
  const next = sentences[index + 1];
  let pushed = false;
  if (next !== undefined && isMarked(next)) {
    if (next.startMs === sentence.endMs) {
      if (next.endMs - endMs < MIN_SENTENCE_MS) return same(sentences);
      pushed = true;
    } else if (endMs > next.startMs) {
      return same(sentences);
    }
  } else {
    const hole = holeAfter(sentences, index, durationMs);
    if (endMs > hole.limitMs - MIN_SENTENCE_MS * hole.count) return same(sentences);
  }
  const result = sentences.map((item, position) => {
    if (position === index) return { ...item, endMs };
    return pushed && position === index + 1 ? { ...item, startMs: endMs } : item;
  });
  return { sentences: result, changed: endMs !== sentence.endMs };
}

// Move o início de uma frase que o permite (`isStartAdjustable`); sobra o mínimo para as frases sem tempo antes dela.
export function adjustStart<T extends Timed>(sentences: readonly T[], index: number, deltaMs: number): AdjustResult<T> {
  const sentence = sentences[index];
  if (sentence === undefined || !isMarked(sentence) || !isStartAdjustable(sentences, index)) return same(sentences);
  const startMs = sentence.startMs + deltaMs;
  if (sentence.endMs - startMs < MIN_SENTENCE_MS) return same(sentences);
  let before = index - 1;
  while (before >= 0 && !isMarked(sentences[before] as Timed)) before -= 1;
  const previous = sentences[before];
  const floorMs =
    (previous !== undefined && isMarked(previous) ? previous.endMs : 0) + MIN_SENTENCE_MS * (index - 1 - before);
  if (startMs < floorMs) return same(sentences);
  return {
    sentences: sentences.map((item, position) => (position === index ? { ...item, startMs } : item)),
    changed: startMs !== sentence.startMs,
  };
}

// ---- Validação do que chega ao servidor ----

// `half`: só um dos tempos; `order`: fora de `0 ≤ início < fim`; `overlap`: começa antes de a marcada anterior acabar;
// `duration`: termina depois do fim do áudio (só conferido quando a duração é conhecida).
export type TimingProblem = 'half' | 'order' | 'overlap' | 'duration';

export function findTimingProblem(sentences: readonly Timed[], durationMs?: number): TimingProblem | null {
  let previousEnd = 0;
  for (const sentence of sentences) {
    if (sentence.startMs === null && sentence.endMs === null) continue;
    if (sentence.startMs === null || sentence.endMs === null) return 'half';
    if (!(sentence.startMs >= 0 && sentence.startMs < sentence.endMs)) return 'order';
    if (sentence.startMs < previousEnd) return 'overlap';
    if (durationMs !== undefined && sentence.endMs > durationMs) return 'duration';
    previousEnd = sentence.endMs;
  }
  return null;
}

export const hasTimings = (sentences: readonly Timed[]) =>
  sentences.some((sentence) => sentence.startMs !== null || sentence.endMs !== null);
