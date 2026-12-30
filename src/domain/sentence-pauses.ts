// Volume do áudio e pausas da fala, base da marcação sugerida (spec 4.3). Funções puras, em quadros de 10 ms.

export const FRAME_MS = 10;

const FRAMES_PER_SLICE = 6000;
// Pausa: quanto abaixo do nível alto da fala (percentil 90), a menor que conta e a brecha que não a interrompe.
// Calibrados com fala real (spec 4.3, "Medição").
const PAUSE_DROP_DB = 20;
const MIN_PAUSE_FRAMES = 12;
const MERGE_GAP_FRAMES = 8;

export type YieldControl = () => Promise<void>;

// Volume (RMS dos canais misturados) a cada 10 ms, um minuto de áudio por fatia.
export async function measureLoudness(
  channels: Float32Array[],
  sampleRate: number,
  yieldControl: YieldControl,
): Promise<Float32Array> {
  const length = channels.reduce((longest, channel) => Math.max(longest, channel.length), 0);
  const perFrame = (sampleRate * FRAME_MS) / 1000;
  const loudness = new Float32Array(Math.ceil(length / perFrame));
  for (let frame = 0; frame < loudness.length; frame += 1) {
    const from = Math.round(frame * perFrame);
    const to = Math.min(Math.round((frame + 1) * perFrame), length);
    let sum = 0;
    for (let at = from; at < to; at += 1) {
      let sample = 0;
      for (const channel of channels) sample += channel[at] ?? 0;
      sample /= channels.length;
      sum += sample * sample;
    }
    loudness[frame] = to > from ? Math.sqrt(sum / (to - from)) : 0;
    // biome-ignore lint/performance/noAwaitInLoops: a pausa entre as fatias é o ponto
    if ((frame + 1) % FRAMES_PER_SLICE === 0) await yieldControl();
  }
  return loudness;
}

// Trecho calado: quadros [from, to).
export type Pause = { from: number; to: number };

export function findPauses(loudness: Float32Array): Pause[] {
  const sorted = Float32Array.from(loudness).sort();
  const speechLevel = sorted[Math.floor(sorted.length * 0.9)] ?? 0;
  const threshold = speechLevel * 10 ** (-PAUSE_DROP_DB / 20);
  const quiet: Pause[] = [];
  let from = -1;
  for (let frame = 0; frame <= loudness.length; frame += 1) {
    const silent = frame < loudness.length && (loudness[frame] as number) <= threshold;
    if (silent && from === -1) from = frame;
    if (!silent && from !== -1) {
      const last = quiet.at(-1);
      if (last !== undefined && from - last.to < MERGE_GAP_FRAMES) last.to = frame;
      else quiet.push({ from, to: frame });
      from = -1;
    }
  }
  return quiet.filter((pause) => pause.to - pause.from >= MIN_PAUSE_FRAMES);
}
