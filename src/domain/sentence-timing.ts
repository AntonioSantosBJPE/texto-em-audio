import { currentGap, type Gap, MIN_SENTENCE_MS, type Timed } from './marking';
import { FRAME_MS, findPauses, type Pause, type YieldControl } from './sentence-pauses';

// Marcação sugerida (spec 4.3): em cada buraco, escolhe uma pausa por divisa pela duração da pausa e pela distância entre
// o tempo de fala de cada frase e o esperado pelo tamanho dela (programação dinâmica).

export { measureLoudness } from './sentence-pauses';

// Calibrados com fala real (spec 4.3, "Medição").
export const TUNING = {
  // Quanto a divisa cai antes da fala seguinte.
  leadMs: 80,
  // Peso do erro de tamanho contra os segundos de pausa.
  lengthWeight: 4,
  // Pausa mais longa que isto não vale mais.
  pauseCapMs: 1350,
  // Desconto da pausa curta, que é quase sempre respiração: cheio em 0 e nada a partir de `shortPauseMs`.
  shortPausePenalty: 0.6,
  shortPauseMs: 300,
  // Somado à duração obtida e à esperada, para a frase curta não dominar a conta.
  smoothingFrames: 60,
  // Divisa no meio da fala, quando não há pausa.
  noPausePenalty: 2,
  // Conferir: vantagem mínima sobre a segunda melhor divisa, pausa mínima e desvio de tamanho.
  doubtMargin: 0.8,
  doubtPauseMs: 250,
  doubtRatio: 1.8,
  // Recusar: pouco contraste entre fala e fundo e quase todas as divisas em dúvida.
  refuseContrastDb: 27,
  refuseDoubtShare: 0.75,
};
export type Tuning = typeof TUNING;

export type SentenceInput = Timed & { text: string };
export type SuggestedTiming = { index: number; startMs: number; endMs: number; doubtful: boolean };
export type Suggestion = { status: 'ok'; timings: SuggestedTiming[] } | { status: 'too-few-pauses' };

// A busca de cada divisa olha até esta distância (em fala) do ponto esperado. É larga de propósito: o ponto esperado
// deriva em áudio longo, e o custo de cada frase não depende dele.
const WINDOW_MIN_FRAMES = 4500;
const WINDOW_SHARE = 0.08;
// Pares de candidatas avaliados antes de devolver o controle: poucas fatias, porque cada `setTimeout` custa uns 4 ms.
const OPS_PER_SLICE = 2_000_000;
const HAN = /\p{Script=Han}/u;
const SPOKEN = /[\p{L}\p{N}]/gu;
// Pontuação no meio da frase, em que o narrador para: conta como mais uma letra.
const INNER_PAUSE = /[,;:—…"“”()]|[.!?](?=\s+\S)/g;

// Tamanho falado de uma frase. Número é lido por extenso e ideograma vale mais de uma sílaba.
export function spokenWeight(text: string): number {
  let weight = 0;
  for (const [character] of text.matchAll(SPOKEN)) {
    if (/\p{N}/u.test(character)) weight += 4;
    else weight += HAN.test(character) ? 2 : 1;
  }
  return Math.max(weight + (text.match(INNER_PAUSE)?.length ?? 0), 1);
}

type Candidate = {
  ms: number;
  // Quadros de fala desde o começo do buraco.
  speech: number;
  // Quadros calados; 0 é divisa no meio da fala.
  pause: number;
};

// As divisas possíveis do buraco: o fim de cada pausa e, onde a fala passa muito tempo sem parar, pontos no meio dela.
function candidatesIn(gap: Gap, pauses: readonly Pause[], count: number, tuning: Tuning) {
  const first = Math.floor(gap.fromMs / FRAME_MS);
  const end = Math.ceil(gap.toMs / FRAME_MS);
  const step = Math.floor(Math.max(MIN_SENTENCE_MS, Math.min(1000, (gap.toMs - gap.fromMs) / count / 2)) / FRAME_MS);
  const candidates: Candidate[] = [];
  let speech = 0;
  let at = first;
  const fits = (ms: number) => ms >= gap.fromMs + MIN_SENTENCE_MS && ms <= gap.toMs - MIN_SENTENCE_MS;
  const addSpoken = (to: number) => {
    for (let frame = at + step; frame <= to - step; frame += step) {
      if (fits(frame * FRAME_MS)) candidates.push({ ms: frame * FRAME_MS, speech: speech + frame - at, pause: 0 });
    }
    speech += to - at;
  };
  for (const pause of pauses) {
    if (pause.to <= first || pause.from >= end) continue;
    const from = Math.max(pause.from, first);
    const to = Math.min(pause.to, end);
    addSpoken(from);
    at = to;
    // Silêncio na ponta do buraco não divide nada.
    if (from === first || to === end) continue;
    // A menor pausa é maior que a antecipação: a divisa cai sempre dentro dela.
    const ms = to * FRAME_MS - tuning.leadMs;
    if (fits(ms)) candidates.push({ ms, speech, pause: to - from });
  }
  addSpoken(end);
  return { candidates, speech };
}

// Primeira candidata com `speech` a partir do valor pedido.
function lowerBound(candidates: readonly Candidate[], speech: number) {
  let low = 0;
  let high = candidates.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((candidates[middle] as Candidate).speech < speech) low = middle + 1;
    else high = middle;
  }
  return low;
}

type Layer = {
  // Primeira candidata da janela; a posição `i` dos vetores é a candidata `from + i`.
  from: number;
  // Melhor pontuação do começo até a candidata, da candidata até o fim, e a anterior escolhida.
  forward: Float64Array;
  backward: Float64Array;
  previous: Int32Array;
};

// Devolve o controle à tela a cada `OPS_PER_SLICE` pares avaliados.
type Pace = (spent: number) => Promise<void>;

type Problem = {
  candidates: readonly Candidate[];
  speech: number;
  expected: readonly number[];
  reward: Float64Array;
  // Nota do tamanho da frase `sentence` com `frames` quadros de fala.
  lengthScore: (sentence: number, frames: number) => number;
  pace: Pace;
};

// A programação dinâmica avalia milhões de pares: os logaritmos saem de uma tabela.
function problemOf(
  weights: readonly number[],
  candidates: readonly Candidate[],
  speech: number,
  tuning: Tuning,
  pace: Pace,
): Problem {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const expected = weights.map((weight) => (speech * weight) / total);
  const logOfFrames = Float64Array.from({ length: speech + 1 }, (_, frames) =>
    Math.log(frames + tuning.smoothingFrames),
  );
  const logOfExpected = expected.map((frames) => Math.log(frames + tuning.smoothingFrames));
  return {
    candidates,
    speech,
    expected,
    reward: Float64Array.from(candidates, ({ pause }) => {
      if (pause === 0) return -tuning.noPausePenalty;
      const ms = pause * FRAME_MS;
      const short = Math.max(0, 1 - ms / tuning.shortPauseMs);
      return Math.min(ms, tuning.pauseCapMs) / 1000 - tuning.shortPausePenalty * short;
    }),
    lengthScore: (sentence, frames) => {
      const ratio = (logOfFrames[frames] as number) - (logOfExpected[sentence] as number);
      return -tuning.lengthWeight * ratio * ratio;
    },
    pace,
  };
}

// Uma camada por divisa, só com as candidatas perto do ponto esperado.
function layersOf({ candidates, speech, expected }: Problem): Layer[] {
  const window = Math.max(WINDOW_MIN_FRAMES, speech * WINDOW_SHARE);
  let before = 0;
  return expected.slice(0, -1).map((frames) => {
    before += frames;
    const from = lowerBound(candidates, before - window);
    const size = lowerBound(candidates, before + window) - from;
    return {
      from,
      forward: new Float64Array(size).fill(-Infinity),
      backward: new Float64Array(size).fill(-Infinity),
      previous: new Int32Array(size).fill(-1),
    };
  });
}

async function scoreForward(layers: readonly Layer[], { candidates, reward, lengthScore, pace }: Problem) {
  for (const [k, layer] of layers.entries()) {
    const last = layers[k - 1];
    for (let i = 0; i < layer.forward.length; i += 1) {
      const candidate = candidates[layer.from + i] as Candidate;
      const own = reward[layer.from + i] as number;
      if (last === undefined) {
        layer.forward[i] = lengthScore(k, candidate.speech) + own;
        continue;
      }
      for (let j = 0; j < last.forward.length; j += 1) {
        const earlier = candidates[last.from + j] as Candidate;
        // Em ordem de posição: daqui em diante nenhuma deixa o mínimo da frase.
        if (earlier.ms > candidate.ms - MIN_SENTENCE_MS) break;
        const score = (last.forward[j] as number) + lengthScore(k, candidate.speech - earlier.speech) + own;
        if (score > (layer.forward[i] as number)) {
          layer.forward[i] = score;
          layer.previous[i] = last.from + j;
        }
      }
      // biome-ignore lint/performance/noAwaitInLoops: a pausa entre as fatias é o ponto
      await pace(last.forward.length);
    }
  }
}

async function scoreBackward(layers: readonly Layer[], { candidates, speech, reward, lengthScore, pace }: Problem) {
  for (let k = layers.length - 1; k >= 0; k -= 1) {
    const layer = layers[k] as Layer;
    const next = layers[k + 1];
    for (let i = 0; i < layer.backward.length; i += 1) {
      const candidate = candidates[layer.from + i] as Candidate;
      if (next === undefined) {
        layer.backward[i] = lengthScore(k + 1, speech - candidate.speech);
        continue;
      }
      for (let j = next.backward.length - 1; j >= 0; j -= 1) {
        const later = candidates[next.from + j] as Candidate;
        if (later.ms < candidate.ms + MIN_SENTENCE_MS) break;
        const score =
          (next.backward[j] as number) +
          lengthScore(k + 1, later.speech - candidate.speech) +
          (reward[next.from + j] as number);
        if (score > (layer.backward[i] as number)) layer.backward[i] = score;
      }
      // biome-ignore lint/performance/noAwaitInLoops: a pausa entre as fatias é o ponto
      await pace(next.backward.length);
    }
  }
}

type Boundary = Candidate & {
  // Vantagem sobre a melhor solução com esta divisa em outro lugar (a mais de 0,3 s); infinita se não há outra.
  margin: number;
};

function bestPath(layers: readonly Layer[], candidates: readonly Candidate[]): Boundary[] | null {
  const end = layers.at(-1);
  if (end === undefined) return [];
  let best = -Infinity;
  let chosen = -1;
  end.forward.forEach((score, i) => {
    const whole = score + (end.backward[i] as number);
    if (whole > best) {
      best = whole;
      chosen = end.from + i;
    }
  });
  if (chosen === -1) return null;

  const boundaries: Boundary[] = [];
  for (let k = layers.length - 1; k >= 0; k -= 1) {
    const layer = layers[k] as Layer;
    const candidate = candidates[chosen] as Candidate;
    let other = -Infinity;
    layer.forward.forEach((score, i) => {
      if (Math.abs((candidates[layer.from + i] as Candidate).ms - candidate.ms) > 300) {
        other = Math.max(other, score + (layer.backward[i] as number));
      }
    });
    boundaries.unshift({ ...candidate, margin: best - other });
    chosen = layer.previous[chosen - layer.from] as number;
  }
  return boundaries;
}

// Sem como pôr as divisas em ordem pela fala, divide o buraco em partes iguais, todas para conferir.
const evenBoundaries = (gap: Gap, count: number): Boundary[] =>
  Array.from({ length: count - 1 }, (_, i) => ({
    ms: gap.fromMs + Math.round(((gap.toMs - gap.fromMs) * (i + 1)) / count),
    speech: 0,
    pause: 0,
    margin: 0,
  }));

async function solveGap(gap: Gap, weights: readonly number[], pauses: readonly Pause[], tuning: Tuning, pace: Pace) {
  const { candidates, speech } = candidatesIn(gap, pauses, weights.length, tuning);
  const problem = problemOf(weights, candidates, speech, tuning, pace);
  const layers = layersOf(problem);
  await scoreForward(layers, problem);
  await scoreBackward(layers, problem);
  const boundaries = bestPath(layers, candidates) ?? evenBoundaries(gap, weights.length);
  const timings = weights.map((_, i) => {
    const boundary = boundaries[i];
    const wanted = (problem.expected[i] as number) + tuning.smoothingFrames;
    const got = (boundary?.speech ?? speech) - (boundaries[i - 1]?.speech ?? 0) + tuning.smoothingFrames;
    return {
      index: gap.first + i,
      startMs: boundaries[i - 1]?.ms ?? gap.fromMs,
      endMs: boundary?.ms ?? gap.toMs,
      // O fim da última frase do buraco não foi escolhido.
      doubtful:
        boundary !== undefined &&
        (boundary.margin < tuning.doubtMargin ||
          boundary.pause * FRAME_MS < tuning.doubtPauseMs ||
          Math.max(got / wanted, wanted / got) > tuning.doubtRatio),
    };
  });
  return { timings, boundaries };
}

// Tempos só das frases sem tempo, um buraco de cada vez. Buraco sem o mínimo para cada frase fica como está. A
// rejeição de `yieldControl` se propaga: é como se cancela.
export async function suggestTimings({
  loudness,
  durationMs,
  sentences,
  yieldControl,
  tuning = TUNING,
}: {
  loudness: Float32Array;
  durationMs: number;
  sentences: readonly SentenceInput[];
  yieldControl: YieldControl;
  tuning?: Tuning;
}): Promise<Suggestion> {
  const { pauses, contrastDb } = findPauses(loudness);
  await yieldControl();
  let ops = 0;
  const pace: Pace = async (spent) => {
    ops += spent;
    if (ops < OPS_PER_SLICE) return;
    ops = 0;
    await yieldControl();
  };
  // Cópia em que os buracos já vistos contam como marcados.
  const work: Timed[] = sentences.map(({ startMs, endMs }) => ({ startMs, endMs }));
  const timings: SuggestedTiming[] = [];
  let divisions = 0;
  let withoutPause = 0;
  for (let gap = currentGap(work, durationMs); gap !== null; gap = currentGap(work, durationMs)) {
    const count = gap.last - gap.first + 1;
    for (let index = gap.first; index <= gap.last; index += 1) work[index] = { startMs: gap.fromMs, endMs: gap.toMs };
    if (gap.toMs - gap.fromMs < MIN_SENTENCE_MS * count) continue;
    const weights = sentences.slice(gap.first, gap.last + 1).map((sentence) => spokenWeight(sentence.text));
    // biome-ignore lint/performance/noAwaitInLoops: um buraco de cada vez
    const solved = await solveGap(gap, weights, pauses, tuning, pace);
    timings.push(...solved.timings);
    divisions += solved.boundaries.length;
    withoutPause += solved.boundaries.filter((boundary) => boundary.pause === 0).length;
  }
  await yieldControl();
  const doubtful = timings.filter((timing) => timing.doubtful).length;
  const unreliable = contrastDb < tuning.refuseContrastDb && doubtful > divisions * tuning.refuseDoubtShare;
  if (timings.length === 0 || withoutPause * 2 > divisions || unreliable) return { status: 'too-few-pauses' };
  return { status: 'ok', timings };
}
