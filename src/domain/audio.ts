export const AUDIO_MAX_BYTES = 50 * 1024 * 1024;
export const AUDIO_FILE_NAME_MAX = 255;
export const AUDIO_PEAKS_COUNT = 1000;
export const AUDIO_PEAK_MAX = 100;
// Teto de sanidade para a duração que o navegador informa; o servidor só confere o limite (spec, "Limites aceitos").
export const AUDIO_DURATION_MAX_MS = 24 * 60 * 60 * 1000;

// O tipo vem da extensão: o navegador varia no que informa para M4A.
const MIME_BY_EXTENSION = { mp3: 'audio/mpeg', m4a: 'audio/mp4' } as const;
export type AudioExtension = keyof typeof MIME_BY_EXTENSION;
export type AudioMimeType = (typeof MIME_BY_EXTENSION)[AudioExtension];
export const AUDIO_MIME_TYPES: readonly AudioMimeType[] = Object.values(MIME_BY_EXTENSION);

export type AudioFileRejection = 'format' | 'empty' | 'size' | 'name';
export type AudioFileCheck =
  | { ok: true; extension: AudioExtension; mimeType: AudioMimeType }
  | { ok: false; reason: AudioFileRejection };

const isExtension = (value: string): value is AudioExtension => value in MIME_BY_EXTENSION;

export function extensionOf(fileName: string): AudioExtension | null {
  const dot = fileName.lastIndexOf('.');
  const extension = dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase();
  return isExtension(extension) ? extension : null;
}

export function extensionForMime(mimeType: string): AudioExtension | null {
  return (
    (Object.keys(MIME_BY_EXTENSION) as AudioExtension[]).find((ext) => MIME_BY_EXTENSION[ext] === mimeType) ?? null
  );
}

// Primeira checagem do navegador (e a do servidor ao iniciar o envio): extensão, nome e tamanho.
export function checkAudioFile(file: { name: string; size: number }): AudioFileCheck {
  const extension = extensionOf(file.name);
  if (extension === null) return { ok: false, reason: 'format' };
  if (file.name.length > AUDIO_FILE_NAME_MAX) return { ok: false, reason: 'name' };
  if (file.size <= 0) return { ok: false, reason: 'empty' };
  if (file.size > AUDIO_MAX_BYTES) return { ok: false, reason: 'size' };
  return { ok: true, extension, mimeType: MIME_BY_EXTENSION[extension] };
}

// Onda do áudio: AUDIO_PEAKS_COUNT inteiros de 0 a 100, cada um o maior valor absoluto (entre todos os canais) da sua
// fatia, relativo ao maior do arquivo. Silêncio dá tudo zero. Com menos amostras que pontos, cada ponto usa a amostra
// mais próxima, em vez de sobrar zero.
export function waveformPeaks(channels: readonly ArrayLike<number>[]): number[] {
  const length = channels.reduce((longest, channel) => Math.max(longest, channel.length), 0);
  const peaks = new Array<number>(AUDIO_PEAKS_COUNT).fill(0);
  if (length === 0) return peaks;
  const amplitude = (index: number) =>
    channels.reduce((largest, channel) => {
      const value = Math.abs(channel[index] ?? 0);
      return Number.isFinite(value) ? Math.max(largest, value) : largest;
    }, 0);
  const raw = peaks.map((_, bucket) => {
    const start = Math.floor((bucket * length) / AUDIO_PEAKS_COUNT);
    const end = Math.max(start + 1, Math.floor(((bucket + 1) * length) / AUDIO_PEAKS_COUNT));
    let largest = 0;
    for (let index = start; index < Math.min(end, length); index++) largest = Math.max(largest, amplitude(index));
    return largest;
  });
  const top = Math.max(...raw);
  if (top === 0) return peaks;
  return raw.map((value) => Math.min(AUDIO_PEAK_MAX, Math.round((value / top) * AUDIO_PEAK_MAX)));
}

export function isValidPeaks(value: readonly number[]): boolean {
  return (
    value.length === AUDIO_PEAKS_COUNT &&
    value.every((peak) => Number.isInteger(peak) && peak >= 0 && peak <= AUDIO_PEAK_MAX)
  );
}

export function isValidDurationMs(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= AUDIO_DURATION_MAX_MS;
}

// O áudio pronto de uma variante, como a tela o mostra (nome, duração, tamanho e onda).
export type VariantAudio = {
  id: string;
  fileName: string;
  sizeBytes: number;
  durationMs: number;
  peaks: number[];
};
export type TextAudio = VariantAudio & { variantId: string };
