import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { goOfflineOnTextRead } from './support/offline';
import { audioState, colorsOff, loopBtn, playBtn, practiceUrl, sentenceBtn } from './support/practice';
import { expectDetail } from './support/study';
import { CLIPS, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async ({ page }) => colorsOff(page));
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;
// Texto que rola nas duas larguras: a folga sob o aviso só se prova com frase no fim da rolagem.
const LONG: [number, number][] = Array.from({ length: 150 }, (_, index) => [index * 50, index * 50 + 40]);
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

    // Falhando outra vez, o foco fica no botão de tocar, nunca no body.
    await alert.getByRole('button', { name: 'Tentar de novo' }).focus();
    const failedAgain = page.waitForEvent('requestfailed');
    await page.keyboard.press('Enter');
    await failedAgain;
    await expect(alert).toContainText('Não foi possível tocar.');
    await expect(playBtn(page)).toBeFocused();

    await page.unroute('**/_serverFn/**');
    await alert.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await expect(alert).toHaveCount(0);
    expect((await audioState(page)).paused).toBe(false);
  });

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 568 },
  ]) {
    test(`o aviso flutua sem mover o texto em ${viewport.width} px`, async ({ page, consoleGuard }) => {
      consoleGuard.allow(FAILED);
      await page.setViewportSize(viewport);
      await page.addInitScript(TRACK_SOUND);
      await login(page);
      const id = await unravelText(page, 'Praticar aviso sem mover', LONG);
      const held: (() => Promise<void>)[] = [];
      let holding = true;
      await page.route('**/_serverFn/**', async (route) => {
        if (!hasAudioUrl(route)) return route.continue();
        if (!holding) return route.abort('failed');
        held.push(() => route.abort('failed'));
      });
      await page.goto(practiceUrl(id));
      await expect(sentenceBtn(page, 1)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => held.length).toBeGreaterThan(0);
      const before = await sentenceBtn(page, 1).boundingBox();

      // A tela pede o áudio ao abrir: a falha chega com o texto já lido.
      holding = false;
      await Promise.all(held.splice(0).map((release) => release()));
      const alert = page.getByRole('alert');
      await expect(alert).toContainText('Não foi possível tocar.');
      expect(await sentenceBtn(page, 1).boundingBox()).toEqual(before);

      // Acima dos controles, sem cobri-los.
      const notice = await alert.boundingBox();
      const play = await playBtn(page).boundingBox();
      const track = await page.locator('[data-track="0"]').boundingBox();
      expect((notice?.y ?? 0) + (notice?.height ?? 0)).toBeLessThanOrEqual(Math.min(play?.y ?? 0, track?.y ?? 0));
      // Nenhuma frase fica presa atrás dele: rolando até o fim, a última passa para cima do aviso.
      const overflow = await sentenceBtn(page, LONG.length).evaluate((node) => {
        const scroller = node.closest('.overflow-y-auto') as HTMLElement;
        scroller.scrollTop = scroller.scrollHeight;
        return scroller.scrollTop;
      });
      expect(overflow, 'o texto precisa rolar para a prova valer').toBeGreaterThan(0);
      const last = await sentenceBtn(page, LONG.length).boundingBox();
      expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual(notice?.y ?? 0);
      await sentenceBtn(page, 1).evaluate((node) => {
        (node.closest('.overflow-y-auto') as HTMLElement).scrollTop = 0;
      });

      await page.unroute('**/_serverFn/**');
      await alert.getByRole('button', { name: 'Tentar de novo' }).focus();
      await page.keyboard.press('Enter');
      await expect(playBtn(page)).toHaveAccessibleName('Pausar');
      await expect(alert).toHaveCount(0);
      expect(await sentenceBtn(page, 1).boundingBox()).toEqual(before);
    });
  }

  // Rede realmente fora (`navigator.onLine` falso): sem `networkMode: 'always'` o Query pausa a leitura do texto e a
  // tela fica no esqueleto, sem aviso nem botão. Rota abortada não prova isso.
  test('sem rede de verdade ao abrir: aviso com "Tentar de novo" em vez do esqueleto eterno', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Praticar sem rede', CLIPS);
    // Abre o Praticar uma vez antes e volta ao detalhe pelo cliente: os arquivos da tela já estão carregados; sem eles,
    // offline, o navegador recarrega a página.
    await page.goto(practiceUrl(id));
    await expect(sentenceBtn(page, 1)).toBeVisible();
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expectDetail(page, 'Praticar sem rede');

    // A rede cai quando a tela pede o texto, depois da sessão (beforeLoad): a consulta nasce com o navegador offline.
    await goOfflineOnTextRead(page, context, id);
    await page.locator(`a[href^="/textos/${id}/praticar"]`).first().click();
    await expect(page.getByText('Não foi possível carregar o texto')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Confira a conexão e tente de novo.');
    await expect(page.getByRole('status', { name: 'Carregando o texto' })).toHaveCount(0);

    await context.setOffline(false);
    await page.unroute('**/_serverFn/**');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(sentenceBtn(page, 1)).toBeVisible();
    await expect(page.getByText('Não foi possível carregar o texto')).toHaveCount(0);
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
