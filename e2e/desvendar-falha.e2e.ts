import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { detailUrl, makeText, patchText } from './support/study';
import {
  clearAudio,
  expectSentence,
  heard,
  listen,
  next,
  reveal,
  TRACK_SOUND,
  translation,
  unravelText,
  unravelUrl,
} from './support/unravel';

test.setTimeout(30_000);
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

test.describe('C-20: o texto falhando e demorando, no Desvendar', () => {
  test('falhando: aviso com "Tentar de novo" que funciona, nunca tela vazia', async ({ page, consoleGuard }) => {
    consoleGuard.allow(FAILED);
    await login(page);
    const { id } = await makeText(page, 'Desvendar que falha', { sentences: 3 });
    // Já em desvendar: o clique é só um link, e a falha provada é a do carregamento da tela.
    await patchText('Desvendar que falha', { phase: 'unraveling' });
    await page.goto(detailUrl(id));
    await expect(page.getByRole('heading', { name: 'Desvendar que falha', level: 1 })).toBeVisible();

    // A primeira chamada da navegação é a da sessão (beforeLoad); a seguinte é a do texto.
    let calls = 0;
    await page.route('**/_serverFn/**', (route) => {
      calls += 1;
      return calls === 1 ? route.continue() : route.abort('failed');
    });
    await page.getByRole('link', { name: 'Continuar desvendando' }).click();
    await expect(page.getByText('Não foi possível carregar o texto')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Confira a conexão e tente de novo.');
    await expect(page.getByRole('link', { name: 'Voltar para Textos' })).toBeVisible();
    await expect(page.getByText('Something went wrong!')).toHaveCount(0);
    await expect(page.getByRole('main')).not.toBeEmpty();

    await page.unroute('**/_serverFn/**');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expectSentence(page, 1);
    await expect(page.getByText('Não foi possível carregar o texto')).toHaveCount(0);
    await next(page).click();
    await expectSentence(page, 2);
  });

  // Rede realmente fora (`navigator.onLine` falso): sem `networkMode: 'always'` o Query pausa a leitura e a tela fica
  // no esqueleto, sem aviso nem botão. Rota abortada não prova isso.
  test('sem rede de verdade ao abrir: aviso com "Tentar de novo" em vez do esqueleto eterno', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await login(page);
    const { id } = await makeText(page, 'Desvendar sem rede', { sentences: 3 });
    await patchText('Desvendar sem rede', { phase: 'unraveling' });
    // Abre o Desvendar uma vez antes: os arquivos da tela vêm do cache; sem eles, offline, o navegador recarrega a página.
    await page.goto(unravelUrl(id));
    await expectSentence(page, 1);
    // Volta ao detalhe pelo cliente (sem recarregar), para a tela do Desvendar seguir carregada.
    await page
      .getByRole('link', { name: /Voltar/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Desvendar sem rede', level: 1 })).toBeVisible();

    // A primeira chamada é a da sessão (beforeLoad): a resposta chega e só então a rede cai, antes de o loader do texto
    // pedir os dados. Assim o navegador já está offline quando a consulta nasce (é aí que o Query a pausava).
    let calls = 0;
    await page.route('**/_serverFn/**', async (route) => {
      calls += 1;
      if (calls > 1) return route.continue().catch(() => undefined);
      const response = await route.fetch();
      await context.setOffline(true);
      return route.fulfill({ response });
    });
    await page.getByRole('link', { name: 'Continuar desvendando' }).click();
    await expect(page.getByText('Não foi possível carregar o texto')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Confira a conexão e tente de novo.');
    await expect(page.getByRole('status', { name: 'Carregando o texto' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Voltar para Textos' })).toBeVisible();

    await context.setOffline(false);
    await page.unroute('**/_serverFn/**');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expectSentence(page, 1);
    await expect(page.getByText('Não foi possível carregar o texto')).toHaveCount(0);
  });

  test('demorando: o formato da tela ocupa o lugar do texto e, ao chegar, a frase aparece', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Desvendar que demora', { sentences: 3 });
    // Já em desvendar: o clique é só um link, e a falha provada é a do carregamento da tela.
    await patchText('Desvendar que demora', { phase: 'unraveling' });
    await page.goto(detailUrl(id));
    await expect(page.getByRole('heading', { name: 'Desvendar que demora', level: 1 })).toBeVisible();

    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    await page.route('**/_serverFn/**', async (route) => {
      calls += 1;
      if (calls > 1) await gate;
      await route.continue().catch(() => undefined);
    });
    await page.getByRole('link', { name: 'Continuar desvendando' }).click();
    const loading = page.getByRole('status', { name: 'Carregando o texto' });
    await expect(loading).toBeVisible();
    await expect(page.getByRole('main')).not.toBeEmpty();
    await expect(page.getByText('Não foi possível carregar o texto')).toHaveCount(0);
    await expect(page.getByText('Texto não encontrado')).toHaveCount(0);

    release();
    await expectSentence(page, 1);
    await expect(loading).toHaveCount(0);
  });
});

test.describe('C-21: o áudio falhando, demorando e apagado', () => {
  test('falhando: o aviso aparece, o resto da tela continua e "Tentar de novo" toca a frase', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Áudio que falha');
    await page.goto(unravelUrl(id, 2));
    await expectSentence(page, 2);

    await page.route('**/_serverFn/**', (route) => (hasAudioUrl(route) ? route.abort('failed') : route.continue()));
    await listen(page).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Não foi possível tocar. Confira a conexão.');
    // O resto da tela segue: a tradução abre e dá para trocar de frase.
    await reveal(page).click();
    await expect(translation(page)).toHaveAttribute('data-translation', 'shown');
    expect((await heard(page)).plays).toEqual([]);

    await page.unroute('**/_serverFn/**');
    await alert.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect.poll(async () => (await heard(page)).plays.length).toBeGreaterThan(0);
    await expect(alert).toHaveCount(0);
    await expect(listen(page)).toBeFocused();
    const result = await heard(page);
    expect(result.plays.every((at) => at >= 1.7 && at <= 3.3)).toBe(true);

    await next(page).click();
    await expectSentence(page, 3);
  });

  test('demorando: o aviso de carregando só aparece depois de 0,3 s e a tela segue usável', async ({ page }) => {
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Áudio que demora');
    await page.goto(unravelUrl(id, 2));
    await expectSentence(page, 2);

    const held: (() => Promise<void>)[] = [];
    await page.route('**/_serverFn/**', async (route) => {
      if (!hasAudioUrl(route)) return route.continue();
      held.push(() => route.continue().catch(() => undefined));
    });
    // Do clique ao primeiro `aria-busy`, medido na própria página: nenhum atraso do teste entra na conta.
    await page.evaluate(() => {
      const button = document.querySelector<HTMLElement>('[data-listen]');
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
    await listen(page).click();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: 'Carregando…' })).toBeVisible();
    const waited = await page.evaluate(() => {
      const box = window as unknown as { __clicked: number; __busy: number };
      return box.__busy - box.__clicked;
    });
    expect(waited, 'o aviso veio antes dos 0,3 s').toBeGreaterThanOrEqual(290);
    expect(waited, 'o aviso demorou demais').toBeLessThan(1500);
    // Esperando o áudio, o resto da tela continua usável.
    await reveal(page).click();
    await expect(translation(page)).toHaveAttribute('data-translation', 'shown');

    await page.unroute('**/_serverFn/**');
    await Promise.all(held.splice(0).map((release) => release()));
    await expect.poll(async () => (await heard(page)).plays.length).toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: 'Ouvir' })).toBeVisible();
  });

  test('apagado: "Este áudio não existe mais", sem "Tentar de novo", e a tela continua', async ({ page }) => {
    await login(page);
    const id = await unravelText(page, 'Áudio apagado');
    await page.goto(unravelUrl(id));
    await expectSentence(page, 1);
    await clearAudio('Áudio apagado');

    await listen(page).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Este áudio não existe mais.');
    await expect(alert.getByRole('button')).toHaveCount(0);
    await next(page).click();
    await expectSentence(page, 2);
    await reveal(page).click();
    await expect(translation(page)).toHaveAttribute('data-translation', 'shown');
  });
});
