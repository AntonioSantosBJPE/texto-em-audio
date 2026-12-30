import { AUDIO_PEAKS_COUNT, bucketMaxima, normalizePeaks } from '@/domain/audio';

// O arquivo é decodificado numa taxa baixa: a onda de 1.000 pontos não precisa de mais, e um MP3 de 50 MB a 44,1 kHz
// estéreo passaria de 1 GB em amostras (o navegador reamostra ao decodificar).
export const DECODE_SAMPLE_RATE = 8000;

// Pontos da onda calculados por vez antes de devolver o controle à tela.
const BUCKETS_PER_SLICE = 20;

export type AudioReading = { durationMs: number; peaks: number[] };

export class AudioUnreadable extends Error {}
export class AudioAborted extends Error {}

export const yieldToMain = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

// A onda em fatias de pontos, com uma pausa entre elas: a tela segue respondendo mesmo num áudio de uma hora.
export async function computePeaks(
  channels: readonly ArrayLike<number>[],
  options: { signal?: AbortSignal; pause?: () => Promise<void> } = {},
): Promise<number[]> {
  const pause = options.pause ?? yieldToMain;
  const length = channels.reduce((longest, channel) => Math.max(longest, channel.length), 0);
  const maxima: number[] = [];
  for (let from = 0; from < AUDIO_PEAKS_COUNT; from += BUCKETS_PER_SLICE) {
    if (options.signal?.aborted) throw new AudioAborted();
    maxima.push(...bucketMaxima(channels, from, Math.min(from + BUCKETS_PER_SLICE, AUDIO_PEAKS_COUNT), length));
    // biome-ignore lint/performance/noAwaitInLoops: a pausa entre as fatias é o ponto
    await pause();
  }
  return normalizePeaks(maxima);
}

// Decodifica o arquivo em `DECODE_SAMPLE_RATE`. Arquivo que não decodifica vira `AudioUnreadable`.
export async function decodeAudio(file: Blob): Promise<{ durationMs: number; channels: Float32Array[] }> {
  let decoded: AudioBuffer;
  try {
    const context = new OfflineAudioContext(1, 1, DECODE_SAMPLE_RATE);
    decoded = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new AudioUnreadable();
  }
  const durationMs = Math.round(decoded.duration * 1000);
  if (decoded.length === 0 || durationMs < 1) throw new AudioUnreadable();
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index));
  return { durationMs, channels };
}

// Lê o arquivo no navegador: duração e onda.
export async function readAudio(file: Blob, signal?: AbortSignal): Promise<AudioReading> {
  const { durationMs, channels } = await decodeAudio(file);
  // As amostras só vivem enquanto a onda é calculada: depois, o buffer fica sem referência.
  const peaks = await computePeaks(channels, signal === undefined ? {} : { signal });
  return { durationMs, peaks };
}
