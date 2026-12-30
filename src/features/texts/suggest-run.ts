import { measureLoudness, type SentenceInput, type Suggestion, suggestTimings } from '@/domain/sentence-timing';
import type { PlayableAudio } from '@/shared/audio/player-types';
import { AudioUnreadable, DECODE_SAMPLE_RATE, decodeAudio, yieldToMain } from './audio-reader';

export class AudioNotDownloaded extends Error {}

export type SuggestRun = {
  // O áudio da tela: a sugestão é dele.
  audio: { id: string; durationMs: number; sizeBytes: number };
  fetchAudio: () => Promise<PlayableAudio | null>;
  sentences: readonly SentenceInput[];
  signal: AbortSignal;
  onProgress: (percent: number) => void;
};

// Baixar vai até 90%; o resto é decodificar e calcular.
const DOWNLOAD_SHARE = 90;
const DECODE_PERCENT = 90;
const CALCULATE_PERCENT = 95;

// Baixa, decodifica e calcula. `audio-changed`: o servidor já tem outro áudio (trocado em outra aba) ou nenhum. O sinal
// abortado rejeita no próximo passo.
export async function runSuggestion({
  audio,
  fetchAudio,
  sentences,
  signal,
  onProgress,
}: SuggestRun): Promise<Suggestion | { status: 'audio-changed' }> {
  const pause = async () => {
    await yieldToMain();
    signal.throwIfAborted();
  };
  let file: Blob;
  try {
    const playable = await fetchAudio();
    signal.throwIfAborted();
    if (playable?.audioFileId !== audio.id) return { status: 'audio-changed' };
    file = await download(playable.url, audio.sizeBytes, signal, onProgress);
  } catch {
    signal.throwIfAborted();
    throw new AudioNotDownloaded();
  }
  onProgress(DECODE_PERCENT);
  const loudness = await loudnessOf(file, pause);
  onProgress(CALCULATE_PERCENT);
  return suggestTimings({ loudness, durationMs: audio.durationMs, sentences, yieldControl: pause });
}

// As amostras só vivem aqui: daqui sai o volume, cem valores por segundo.
async function loudnessOf(file: Blob, pause: () => Promise<void>): Promise<Float32Array> {
  const { channels } = await decodeAudio(file);
  if (channels.length === 0) throw new AudioUnreadable();
  return measureLoudness(channels, DECODE_SAMPLE_RATE, pause);
}

// `no-store`: o `<audio>` pode ter deixado no cache HTTP a resposta sem cabeçalho CORS da mesma URL.
async function download(
  url: string,
  sizeBytes: number,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<Blob> {
  const response = await fetch(url, { cache: 'no-store', mode: 'cors', credentials: 'omit', signal });
  if (!response.ok || response.body === null) throw new AudioNotDownloaded();
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  for (;;) {
    // biome-ignore lint/performance/noAwaitInLoops: o corpo chega em pedaços, um depois do outro
    const { done, value } = await reader.read();
    if (done) return new Blob(chunks);
    chunks.push(value);
    received += value.length;
    onProgress(Math.min(DOWNLOAD_SHARE, Math.floor((DOWNLOAD_SHARE * received) / sizeBytes)));
  }
}
