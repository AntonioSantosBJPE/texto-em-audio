import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SEED = join(import.meta.dirname, '..', '..', 'seed', 'audio');

export type AudioFixture = { name: string; mimeType: string; buffer: Buffer };

export const audioFixture = (file: string, name: string): AudioFixture => ({
  name,
  mimeType: file.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg',
  buffer: readFileSync(join(SEED, file)),
});

// MP3 de quadros constantes: copiar o mesmo arquivo várias vezes dá um áudio mais longo (cerca de 8 s por cópia), para o
// teste navegar com o áudio ainda tocando.
export const longMp3 = (name: string, copies = 8): AudioFixture => {
  const one = readFileSync(join(SEED, 'exemplo-1.mp3'));
  return { name, mimeType: 'audio/mpeg', buffer: Buffer.concat(Array.from({ length: copies }, () => one)) };
};

// Quando o navegador cria o `Audio` do app, guarda a referência: o teste confere que o elemento é o mesmo ao navegar.
export const TRACK_AUDIO_ELEMENTS = () => {
  const Original = window.Audio;
  const created: HTMLAudioElement[] = [];
  (window as unknown as { __audios: HTMLAudioElement[] }).__audios = created;
  window.Audio = function trackedAudio(this: unknown, ...args: ConstructorParameters<typeof Audio>) {
    const element = new Original(...args);
    created.push(element);
    return element;
  } as unknown as typeof Audio;
};

// Quadro MPEG-1 camada III: tamanho em bytes e taxa (kbps) lidos do cabeçalho de 4 bytes em `at`, ou null se ali não há um.
const BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const SAMPLE_RATES = [44_100, 48_000, 32_000];
function frameAt(buffer: Buffer, at: number): { length: number; kbps: number } | null {
  const b1 = buffer[at + 1] ?? 0;
  const b2 = buffer[at + 2] ?? 0;
  if (buffer[at] !== 0xff || (b1 & 0xfe) !== 0xfa) return null; // sync, MPEG-1, camada III
  const kbps = BITRATES[b2 >> 4] ?? 0;
  const rate = SAMPLE_RATES[(b2 >> 2) & 3];
  if (kbps === 0 || rate === undefined) return null;
  return { length: Math.floor((144_000 * kbps) / rate) + ((b2 >> 1) & 1), kbps };
}

// Primeiro quadro de verdade a partir de `from`: o cabeçalho tem de ser seguido de outro cabeçalho válido.
function nextFrame(buffer: Buffer, from: number): number {
  for (let at = from; at < buffer.length - 4; at++) {
    const frame = frameAt(buffer, at);
    if (frame !== null && frameAt(buffer, at + frame.length) !== null) return at;
  }
  throw new Error('MP3 sem quadro válido');
}

// MP3 mais curto, para os testes que provam o que acontece quando o áudio acaba (passar à próxima da fila, parar no fim)
// e não o tempo que ele leva. Tira a etiqueta ID3 e o quadro "Info" (que declara a duração total do original, e tem o
// próprio tamanho, lido do cabeçalho dele) e fica com os primeiros `seconds` segundos de quadros, pela taxa do primeiro
// quadro de áudio. O áudio é de verdade: o navegador toca e dispara `ended`.
export const shortMp3 = (file: string, name: string, seconds: number): AudioFixture => {
  const source = readFileSync(join(SEED, file));
  const id3 = source.subarray(0, 3).toString('latin1') === 'ID3';
  const afterTag = id3
    ? 10 + (((source[6] ?? 0) << 21) | ((source[7] ?? 0) << 14) | ((source[8] ?? 0) << 7) | (source[9] ?? 0))
    : 0;
  let start = nextFrame(source, afterTag);
  const first = frameAt(source, start);
  if (first !== null && source.subarray(start, start + first.length).includes('Info')) {
    start = nextFrame(source, start + first.length);
  }
  const audio = frameAt(source, start);
  const bytesPerSecond = ((audio?.kbps ?? 32) * 1000) / 8;
  return { name, mimeType: 'audio/mpeg', buffer: source.subarray(start, start + Math.round(seconds * bytesPerSecond)) };
};
