import type { Page } from '@playwright/test';
import { type AudioFixture, shortMp3 } from './audio-files';
import { setPhase, shareAudio } from './db';
import { expect } from './fixtures';
import { createText } from './texts';

// Apoio dos e2e de Ouvir: textos da conta com áudio de verdade (o primeiro por envio, os outros com o mesmo arquivo).

export type PlayableSpec = { title: string; phase?: string; tag?: string };

// Cada texto nasce pela tela (com a tag, se pedida); o áudio do primeiro é enviado pelo passo 3 e os outros o repartem.
export async function makePlayables(
  page: Page,
  specs: PlayableSpec[],
  audio: AudioFixture = shortMp3('exemplo-1.mp3', 'ouvir.mp3', 3),
) {
  for (const [index, spec] of specs.entries()) {
    // biome-ignore lint/performance/noAwaitInLoops: o cadastro usa a mesma tela, um texto por vez
    const id = await createText(page, spec.title, spec.tag === undefined ? {} : { tag: spec.tag });
    if (index === 0) {
      await page.goto(`/textos/${id}/editar?passo=3`);
      await page.getByLabel('Arquivo de áudio').setInputFiles(audio);
      await expect(page.getByRole('group', { name: 'Áudio da variante' }).getByRole('slider')).toBeVisible();
    }
    if (spec.phase !== undefined) await setPhase(spec.title, spec.phase);
  }
  const [first, ...others] = specs;
  if (first !== undefined && others.length > 0)
    await shareAudio(
      first.title,
      others.map((spec) => spec.title),
    );
}

export const MINI = (page: Page) => page.getByRole('region', { name: 'Player' });
export const queueItem = (page: Page, title: string) =>
  page.getByRole('list', { name: 'Fila' }).getByRole('listitem').filter({ hasText: title });
export const queueTitles = (page: Page) => page.getByRole('list', { name: 'Fila' }).getByRole('heading', { level: 3 });
export const panel = (page: Page) => page.getByRole('region', { name: 'Tocando' });

// A Media Session é do navegador: o teste guarda o que o app registra e chama o mesmo gatilho que a tela bloqueada chamaria.
export const CAPTURE_MEDIA_SESSION = () => {
  const handlers: Record<string, () => void> = {};
  (window as unknown as { __mediaHandlers: typeof handlers }).__mediaHandlers = handlers;
  const session = navigator.mediaSession;
  const original = session.setActionHandler.bind(session);
  session.setActionHandler = (action, handler) => {
    if (handler === null) delete handlers[action];
    else handlers[action] = handler as () => void;
    original(action, handler);
  };
};
export const mediaAction = (page: Page, action: 'nexttrack' | 'previoustrack') =>
  page.evaluate(
    (name) => (window as unknown as { __mediaHandlers: Record<string, () => void> }).__mediaHandlers[name]?.(),
    action,
  );
export const mediaTitle = (page: Page) => page.evaluate(() => navigator.mediaSession.metadata?.title ?? '');
