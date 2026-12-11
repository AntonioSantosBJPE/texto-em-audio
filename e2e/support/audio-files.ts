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

// MP3 mais curto, para os testes que provam o que acontece quando o áudio acaba (passar à próxima da fila, parar no fim)
// e não o tempo que ele leva. Tira a etiqueta ID3 e o quadro "Info" (que declara a duração total do original) e fica com
// os primeiros `seconds` segundos de quadros, a 32 kbps (4000 bytes por segundo). O áudio é de verdade: o navegador toca e dispara `ended`.
export const shortMp3 = (file: string, name: string, seconds: number): AudioFixture => {
  const source = readFileSync(join(SEED, file));
  const id3 = source.subarray(0, 3).toString('latin1') === 'ID3';
  let offset = id3
    ? 10 + (((source[6] ?? 0) << 21) | ((source[7] ?? 0) << 14) | ((source[8] ?? 0) << 7) | (source[9] ?? 0))
    : 0;
  if (source.subarray(offset, offset + 80).includes('Info')) {
    const padding = ((source[offset + 2] ?? 0) >> 1) & 1;
    offset += Math.floor((144 * 32_000) / 44_100) + padding;
  }
  return { name, mimeType: 'audio/mpeg', buffer: source.subarray(offset, offset + seconds * 4000) };
};
