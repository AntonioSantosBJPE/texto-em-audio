import type { Page, Route } from '@playwright/test';
import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { expectDetail } from './support/study';
import { createText } from './support/texts';
import {
  CLIPS,
  expectSentence,
  heard,
  LONG_FIRST,
  listen,
  MINI,
  next,
  TRACK_SOUND,
  unravelText,
  unravelUrl,
} from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Segura toda resposta do servidor que traz o endereço do áudio (o pedido do motor leva `variantIds`).
async function holdAudioUrl(page: Page) {
  const held: Route[] = [];
  await page.route(
    (url) => url.pathname.startsWith('/_serverFn/'),
    async (route) => {
      if (route.request().postData()?.includes('variantIds')) held.push(route);
      else await route.continue();
    },
  );
  const release = async () => {
    await page.unroute((url) => url.pathname.startsWith('/_serverFn/'));
    await Promise.all(held.splice(0).map((route) => route.continue()));
  };
  return { held, release };
}

async function open(page: Page, title: string, timings = CLIPS) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  return unravelText(page, title, timings);
}

test.describe('C-13: "Ouvir" e a parada no fim da frase', () => {
  test('toca só a frase e para no fim dela, com folga de 100 ms (medida no elemento de áudio)', async ({ page }) => {
    const id = await open(page, 'Ouvir e parar');
    await page.goto(unravelUrl(id, 2));
    await expectSentence(page, 2);
    await listen(page).click();
    await expect.poll(async () => (await heard(page)).plays.length).toBeGreaterThan(0);
    await expect.poll(async () => (await heard(page)).paused, { timeout: 10_000 }).toBe(true);
    const result = await heard(page);
    // A frase 2 vai de 1,8 a 3,3 s: nada antes do começo dela e nada além do fim mais a folga de 100 ms.
    expect(Math.min(...result.times)).toBeGreaterThanOrEqual(1.7);
    expect(Math.max(...result.times)).toBeLessThanOrEqual(3.3 + 0.1);
    expect(result.at).toBeLessThanOrEqual(3.3 + 0.1);
    // E chegou ao fim dela: parar logo depois de começar também passaria pelos tetos.
    expect(result.at).toBeGreaterThanOrEqual(3.3 - 0.1);
    expect(result.plays.every((at) => at >= 1.7 && at <= 3.3)).toBe(true);
  });

  test('apertar "Ouvir" de novo recomeça a frase do início', async ({ page }) => {
    const id = await open(page, 'Ouvir de novo', LONG_FIRST);
    await page.goto(unravelUrl(id));
    await listen(page).click();
    await expect.poll(async () => (await heard(page)).at).toBeGreaterThan(1);
    const before = (await heard(page)).at;
    await listen(page).click();
    await expect.poll(async () => (await heard(page)).plays.length).toBeGreaterThan(1);
    const again = (await heard(page)).plays.at(-1) ?? 99;
    expect(again, 'recomeçou do início da frase').toBeLessThan(before);
    expect(again).toBeLessThan(0.5);
  });

  test('trocar de frase e sair da tela com o som tocando param o som', async ({ page }) => {
    const id = await open(page, 'Parar o som', LONG_FIRST);
    await page.goto(unravelUrl(id));
    await listen(page).click();
    await expect.poll(async () => (await heard(page)).times.length).toBeGreaterThan(0);
    expect((await heard(page)).paused).toBe(false);
    await next(page).click();
    await expectSentence(page, 2);
    expect((await heard(page)).paused, 'parou ao trocar de frase').toBe(true);
    // A frase nova não toca sozinha: o critério é o silêncio, e só o tempo mostra que ele não é quebrado depois.
    const quiet = (await heard(page)).plays.length;
    await page.waitForTimeout(500);
    const after = await heard(page);
    expect(after.plays.length).toBe(quiet);
    expect(after.paused).toBe(true);

    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await page.goto(unravelUrl(id));
    await listen(page).click();
    await expect.poll(async () => (await heard(page)).paused).toBe(false);
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expectDetail(page, 'Parar o som');
    await expect.poll(async () => (await heard(page)).paused).toBe(true);
  });
});

test.describe('C-14: corridas com a URL do áudio pendente', () => {
  test('trocar de frase e ouvir outra: só a última toca', async ({ page }) => {
    const id = await open(page, 'Corrida última');
    await page.goto(unravelUrl(id));
    const { held, release } = await holdAudioUrl(page);
    await listen(page).click();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await next(page).click();
    await expectSentence(page, 2);
    await listen(page).click();
    expect((await heard(page)).plays, 'nada soa com as respostas retidas').toEqual([]);

    await release();
    await expect.poll(async () => (await heard(page)).plays.length).toBeGreaterThan(0);
    await expect.poll(async () => (await heard(page)).paused, { timeout: 10_000 }).toBe(true);
    const result = await heard(page);
    // Só a frase 2 (1,8 a 3,3 s) soou: a 1 (0 a 0,6 s) nunca.
    expect(Math.min(...result.times)).toBeGreaterThanOrEqual(1.7);
    expect(result.plays.every((at) => at >= 1.7)).toBe(true);
  });

  test('trocar de frase sem ouvir de novo: a resposta atrasada da anterior não toca', async ({ page }) => {
    const id = await open(page, 'Corrida trocar');
    await page.goto(unravelUrl(id));
    const { held, release } = await holdAudioUrl(page);
    await listen(page).click();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await next(page).click();
    await expectSentence(page, 2);
    await release();
    // O pedido já tinha sido cancelado: o que chega depois não vira som. Só o tempo mostra que nada toca depois.
    await page.waitForTimeout(800);
    const result = await heard(page);
    expect(result.plays).toEqual([]);
    expect(result.paused).toBe(true);
  });

  test('sair da tela com a resposta pendente: nada toca', async ({ page }) => {
    const id = await open(page, 'Corrida sair');
    await page.goto(unravelUrl(id));
    const { held, release } = await holdAudioUrl(page);
    await listen(page).click();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expectDetail(page, 'Corrida sair');
    await release();
    await page.waitForTimeout(800);
    const result = await heard(page);
    expect(result.plays).toEqual([]);
    expect(result.paused).toBe(true);
    await expect(MINI(page).getByRole('button', { name: 'Pausar' })).toHaveCount(0);
  });
});

test.describe('C-15: entrar com outro áudio tocando', () => {
  test('pausa e guarda o ponto; ao sair, o mini-player volta com o ponto', async ({ page }) => {
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    // O texto B é onde se entra no Desvendar; o A é o que toca antes, pelo cadastro (áudio longo).
    await createText(page, 'Entrar no Desvendar', { body: 'Um. Dois.' });
    const idA = await createText(page, 'Tocando antes');
    await page.goto(`/textos/${idA}/editar?passo=3`);
    await page.getByLabel('Arquivo de áudio').setInputFiles(longMp3('longo.mp3', 8));
    const card = page.getByRole('group', { name: 'Áudio da variante' });
    await expect(card.getByRole('slider')).toBeVisible({ timeout: 30_000 });
    await card.getByRole('button', { name: 'Tocar' }).click();
    await expect.poll(async () => (await heard(page)).at).toBeGreaterThan(0.5);
    await expect(MINI(page)).toContainText('Tocando antes');

    // Daqui em diante só navegação dentro do app: o motor (e o elemento de áudio) continuam os mesmos.
    await page
      .getByRole('navigation', { name: 'Menu lateral' })
      .getByRole('link', { name: 'Textos', exact: true })
      .click();
    await page.getByRole('link', { name: 'Entrar no Desvendar' }).click();
    await page.getByRole('button', { name: 'Começar a desvendar' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar no Desvendar', level: 1 })).toBeVisible();

    await expect.poll(async () => (await heard(page)).paused).toBe(true);
    const paused = await heard(page);
    expect(paused.count, 'o mesmo elemento de áudio').toBe(1);
    expect(paused.at, 'o ponto ficou guardado').toBeGreaterThan(0.5);
    await expect(MINI(page)).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Menu lateral' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expectDetail(page, 'Entrar no Desvendar');
    // O mini-player volta, parado e no mesmo ponto; o som não recomeçou sozinho.
    await expect(MINI(page)).toContainText('Tocando antes');
    await expect(MINI(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
    const back = await heard(page);
    expect(back.paused).toBe(true);
    expect(back.at).toBeCloseTo(paused.at, 1);
  });
});
