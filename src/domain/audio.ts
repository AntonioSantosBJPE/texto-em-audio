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
//
// Em dois tempos para a tela calcular por partes sem travar: `bucketMaxima` dá o maior valor absoluto de cada ponto
// pedido (qualquer faixa de pontos, em qualquer ordem) e `normalizePeaks` põe tudo na escala de 0 a 100.
export function bucketMaxima(
  channels: readonly ArrayLike<number>[],
  fromBucket: number,
  toBucket: number,
  length = channels.reduce((longest, channel) => Math.max(longest, channel.length), 0),
): number[] {
  const out: number[] = [];
  for (let bucket = fromBucket; bucket < toBucket; bucket++) {
    if (length === 0) {
      out.push(0);
      continue;
    }
    const start = Math.floor((bucket * length) / AUDIO_PEAKS_COUNT);
    const end = Math.min(Math.max(start + 1, Math.floor(((bucket + 1) * length) / AUDIO_PEAKS_COUNT)), length);
    let largest = 0;
    for (let index = start; index < end; index++) {
      for (const channel of channels) {
        const value = Math.abs(channel[index] ?? 0);
        if (Number.isFinite(value) && value > largest) largest = value;
      }
    }
    out.push(largest);
  }
  return out;
}

export function normalizePeaks(maxima: readonly number[]): number[] {
  const top = maxima.reduce((largest, value) => Math.max(largest, value), 0);
  if (top === 0) return maxima.map(() => 0);
  return maxima.map((value) => Math.min(AUDIO_PEAK_MAX, Math.round((value / top) * AUDIO_PEAK_MAX)));
}

export function waveformPeaks(channels: readonly ArrayLike<number>[]): number[] {
  return normalizePeaks(bucketMaxima(channels, 0, AUDIO_PEAKS_COUNT));
}

// O nome acima do limite é encurtado no meio do nome, mantendo a extensão (a tela não mostra erro por isso).
export function limitFileName(fileName: string): string {
  if (fileName.length <= AUDIO_FILE_NAME_MAX) return fileName;
  const dot = fileName.lastIndexOf('.');
  const extension = dot < 0 ? '' : fileName.slice(dot);
  return fileName.slice(0, AUDIO_FILE_NAME_MAX - extension.length) + extension;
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

// Teto de variantes numa consulta de reprodução (uma fila inteira cabe).
export const PLAYABLE_MAX_VARIANTS = 500;

// O que o motor precisa para tocar uma variante. A URL vale até `expiresAt` e só vive na memória.
export type PlayableAudio = {
  variantId: string;
  textId: string;
  title: string;
  variantLabel: string;
  audioFileId: string;
  durationMs: number;
  url: string;
  expiresAt: string;
};
