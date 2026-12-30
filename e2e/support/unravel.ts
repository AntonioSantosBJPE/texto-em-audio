import type { Page } from '@playwright/test';
import { Client } from 'pg';
import { type AudioFixture, shortMp3 } from './audio-files';
import { E2E_DB_NAME, E2E_USER, testDatabaseUrl, withDatabase } from './env';
import { expect } from './fixtures';
import { makeText } from './study';

// Apoio dos e2e do Desvendar: o que soa é medido no elemento de áudio de verdade, e o resto vai direto ao banco.

// Frases curtas e separadas no áudio de exemplo (8,3 s): 0–0,6 · 1,8–3,3 · 4,2–5,7 · 6,3–8. A primeira vale quase o áudio
// todo (a que o teste interrompe) e a quarta chega ao fim dele.
export const CLIPS: [number, number][] = [
  [0, 600],
  [1800, 3300],
  [4200, 5700],
  [6300, 8000],
];
export const LONG_FIRST: [number, number][] = [[0, 8000], ...CLIPS.slice(1)];

// Áudio de 3 s com o nome que o envio confere, e quatro frases que cabem nele: para os testes que só precisam de uma
// passada inteira (a fila, o aviso), não do tempo que ela leva.
export const SHORT_AUDIO = shortMp3('exemplo-1.mp3', 'marcacao-1.mp3', 3);
export const SHORT_CLIPS: [number, number][] = [
  [0, 300],
  [600, 1100],
  [1400, 1900],
  [2100, 2900],
];

export type Heard = { audios: HTMLAudioElement[]; times: number[]; plays: number[] };

// Guarda cada posição em que um elemento de áudio estava tocando e cada início de som.
export const TRACK_SOUND = () => {
  const Original = window.Audio;
  const heard: Heard = { audios: [], times: [], plays: [] };
  (window as unknown as { __heard: Heard }).__heard = heard;
  window.Audio = function trackedAudio(this: unknown, ...args: ConstructorParameters<typeof Audio>) {
    const element = new Original(...args);
    heard.audios.push(element);
    element.addEventListener('playing', () => heard.plays.push(element.currentTime));
    element.addEventListener('timeupdate', () => {
      if (!element.paused) heard.times.push(element.currentTime);
    });
    return element;
  } as unknown as typeof Audio;
};

export const heard = (page: Page) =>
  page.evaluate(() => {
    const { audios, times, plays } = (window as unknown as { __heard: Heard }).__heard;
    return {
      times,
      plays,
      paused: audios.every((audio) => audio.paused),
      count: audios.length,
      at: audios[0]?.currentTime ?? -1,
    };
  });

export const unravelUrl = (id: string, frase?: number, variante?: string) => {
  const params = new URLSearchParams();
  if (variante !== undefined) params.set('variante', variante);
  if (frase !== undefined) params.set('frase', String(frase));
  const query = params.toString();
  return `/textos/${id}/desvendar${query === '' ? '' : `?${query}`}`;
};

export const search = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
export const pathOf = (page: Page) => new URL(page.url()).pathname;

// A frase na tela (o parágrafo grande), os botões e a região que anuncia.
// Só a do Desvendar: os cards e as difíceis também têm `p[lang]`, e a tela de onde se veio ainda está lá quando a URL muda.
export const sentenceText = (page: Page) => page.locator('[data-unravel-sentence]');
export const next = (page: Page) => page.getByRole('button', { name: /^(Próxima|Concluir)$/ });
export const previous = (page: Page) => page.getByRole('button', { name: 'Anterior' });
export const listen = (page: Page) => page.getByRole('button', { name: /^(Ouvir|Carregando…)$/ });
export const reveal = (page: Page) => page.getByRole('button', { name: /tradução$/ });
export const translation = (page: Page) => page.locator('[data-translation]');
export const announcer = (page: Page) => page.getByRole('status').filter({ hasText: /^Frase \d+ de \d+/ });
export const MINI = (page: Page) => page.getByRole('region', { name: 'Player' });

// Texto de quatro frases com áudio e marcas de verdade, e o endereço do Desvendar dele.
export async function unravelText(
  page: Page,
  title: string,
  timings: ([number, number] | null)[] = CLIPS,
  audio: AudioFixture | true = true,
) {
  const made = await makeText(page, title, { sentences: timings.length, audio, timings });
  return made.id;
}

// Espera a tela do Desvendar mostrar a frase `n` (as frases dos textos de teste chamam-se "Frase n.").
export const expectSentence = (page: Page, n: number) => expect(sentenceText(page)).toHaveText(`Frase ${n}.`);

async function withDb<T>(run: (client: Client, owner: string) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  try {
    return await run(client, `(select id from "user" where email = '${E2E_USER.email}')`);
  } finally {
    await client.end();
  }
}

export async function readPhase(title: string): Promise<string> {
  return withDb(async (client, owner) => {
    const rows = await client.query(`select phase from text where title = $1 and user_id = ${owner}`, [title]);
    return rows.rows[0]?.phase as string;
  });
}

// O áudio some da variante (o arquivo apagado): quem ainda tem a tela aberta descobre ao pedir o som.
export async function clearAudio(title: string) {
  await withDb((client, owner) =>
    client.query(
      `update text_variant set audio_file_id = null where text_id = (select id from text where title = $1 and user_id = ${owner})`,
      [title],
    ),
  );
}

// Apaga a frase de posição `position` (a primeira é 0) da primeira variante.
export async function removeSentenceAt(title: string, position: number) {
  await withDb((client, owner) =>
    client.query(
      `delete from sentence where position = $2 and variant_id = (select id from text_variant where position = 0 and text_id = (select id from text where title = $1 and user_id = ${owner}))`,
      [title, position],
    ),
  );
}

// A última frase vista que o banco guarda na primeira variante: o número na tela, `fim` ou `null` sem registro.
export async function readPosition(title: string): Promise<number | 'fim' | null> {
  return withDb(async (client, owner) => {
    const { rows } = await client.query(
      `select s.position from unravel_position p
         join text_variant v on v.id = p.variant_id and v.position = 0
         join text t on t.id = v.text_id
         left join sentence s on s.id = p.sentence_id
        where t.title = $1 and t.user_id = ${owner}`,
      [title],
    );
    if (rows.length === 0) return null;
    return rows[0].position === null ? 'fim' : (rows[0].position as number) + 1;
  });
}

export const resumeNotice = (page: Page) => page.getByRole('status').filter({ hasText: /^Continuando da frase/ });
