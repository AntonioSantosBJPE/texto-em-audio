import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioState, loopBtn, playBtn, practiceUrl, sentenceBtn } from './support/practice';
import { CLIPS, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;
const hasAudioUrl = (route: { request: () => { postData: () => string | null } }) =>
  route.request().postData()?.includes('variantIds') === true;

test.describe('C-12: o áudio do Praticar falhando e demorando', () => {
  test('falhando: o aviso aparece, o resto da tela continua e "Tentar de novo" toca', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Praticar áudio que falha', CLIPS);
    await page.route('**/_serverFn/**', (route) => (hasAudioUrl(route) ? route.abort('failed') : route.continue()));
    await page.goto(practiceUrl(id));

    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Não foi possível tocar. Confira a conexão.');
    // O texto e os controles seguem: as frases estão na tela e o laço liga pelo teclado.
    await expect(sentenceBtn(page, 2)).toBeVisible();
    await page.keyboard.press('r');
    await expect(loopBtn(page)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('r');
    expect((await audioState(page)).paused).toBe(true);

    await page.unroute('**/_serverFn/**');
    await alert.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await expect(alert).toHaveCount(0);
    expect((await audioState(page)).paused).toBe(false);
  });

  test('demorando: "Carregando" só aparece depois de 0,3 s e a tela segue usável', async ({ page }) => {
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Praticar áudio que demora', CLIPS);
    const held: (() => Promise<void>)[] = [];
    await page.route('**/_serverFn/**', async (route) => {
      if (!hasAudioUrl(route)) return route.continue();
      held.push(() => route.continue().catch(() => undefined));
    });
    await page.goto(practiceUrl(id));
    await expect(sentenceBtn(page, 1)).toBeVisible();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    // Esperar a carga da tela não é pedir para tocar: sem "Carregando".
    await expect(playBtn(page)).toHaveAccessibleName('Tocar');

    // Do clique ao primeiro `aria-busy`, medido na própria página: nenhum atraso do teste entra na conta.
    await page.evaluate(() => {
      const button = document.querySelector<HTMLElement>('[data-play]');
      const box = window as unknown as { __clicked: number; __busy: number };
      box.__clicked = 0;
      box.__busy = 0;
      button?.addEventListener('click', () => {
        box.__clicked = performance.now();
      });
      new MutationObserver(() => {
        if (box.__busy === 0 && button?.getAttribute('aria-busy') === 'true') box.__busy = performance.now();
      }).observe(button as Node, { attributes: true, attributeFilter: ['aria-busy'] });
    });
    await playBtn(page).click();
    await expect(page.getByRole('button', { name: 'Carregando' })).toBeVisible();
    const waited = await page.evaluate(() => {
      const box = window as unknown as { __clicked: number; __busy: number };
      return box.__busy - box.__clicked;
    });
    expect(waited, 'o aviso veio antes dos 0,3 s').toBeGreaterThanOrEqual(290);
    expect(waited, 'o aviso demorou demais').toBeLessThan(1500);
    // Esperando o áudio, o resto da tela continua usável.
    await page.keyboard.press('r');
    await expect(loopBtn(page)).toHaveAttribute('aria-pressed', 'true');

    await page.unroute('**/_serverFn/**');
    await Promise.all(held.splice(0).map((release) => release()));
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    expect((await audioState(page)).paused).toBe(false);
  });
});
