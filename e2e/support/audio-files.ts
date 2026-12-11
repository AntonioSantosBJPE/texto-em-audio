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
