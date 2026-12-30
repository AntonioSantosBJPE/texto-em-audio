import { writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { animationsSettled, axeViolations } from './support/axe';
import { readCardRows, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioState, expectReady, playBtn, practiceUrl, sentenceBtn } from './support/practice';
import { checkAxeAndScroll, patchSentences, sentenceId, uploadAudio } from './support/study';
import { createText } from './support/texts';
import { TRACK_SOUND, unravelUrl } from './support/unravel';

const FRASES = 500;
// 500 frases de 16 ms cobrindo os primeiros 8 s do áudio de exemplo (8,3 s).
const TIMINGS: [number, number][] = Array.from({ length: FRASES }, (_, index) => [index * 16, index * 16 + 16]);
// Frases do tamanho das de um texto real: 12 palavras cada, 6.000 no parágrafo.
const PALAVRAS = 12;
const LONGO = Array.from({ length: FRASES }, (_, index) => `I am to be at it so we do go on up ${index + 1}.`);
const BODY =
  'I am Oliver Grant. I am a man and I am 31 years old. I am British. I am from Wales, so I am Welsh. I am a nurse.';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Capturas para conferir com o protótipo, só quando pedidas.
async function capture(page: Page, name: string) {
  const dir = process.env.CAPTURAS;
  if (dir === undefined) return;
  await animationsSettled(page);
  await page.screenshot({ path: `${dir}/${name}.png` });
}

const word = (page: Page, text: string) => page.locator('[data-word]', { hasText: new RegExp(`^${text}$`) }).first();
const panel = (page: Page) => page.getByRole('dialog');
const toggle = (page: Page) => page.getByRole('switch', { name: 'Cores das palavras' });

test('C-06: a palavra abre o quadro sem tocar, o status recolore na hora e sobrevive ao recarregar', async ({
  page,
}) => {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await createText(page, 'Oliver Grant', { body: BODY });
  await uploadAudio(page, id);
  await patchSentences(
    'Oliver Grant',
    0,
    Array.from({ length: 5 }, (_, index) => ({ timing: [index * 1200, index * 1200 + 1100], translation: 'Eu sou.' })),
  );
  await page.goto(practiceUrl(id));
  await expect(word(page, 'Oliver')).toHaveClass(/decoration-solid/);

  await word(page, 'Oliver').click();
  await expect(panel(page)).toContainText('1 vez neste texto');
  await panel(page).getByRole('button', { name: 'Ignorada' }).click();
  await expect(word(page, 'Oliver')).toHaveClass(/decoration-dotted/);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(word(page, 'Oliver')).toBeFocused();
  await word(page, 'British').click();
  await panel(page).getByRole('button', { name: 'Aprendendo' }).click();
  await expect(word(page, 'British')).toHaveClass(/decoration-dashed/);
  await capture(page, 'praticar-popover-1280');
  await panel(page).getByRole('button', { name: 'Ouvir desta frase' }).click();
  await expect(sentenceBtn(page, 3).locator('button')).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Escape');

  await page.reload();
  await expect(word(page, 'Oliver')).toHaveClass(/decoration-dotted/);
  await expect(word(page, 'British')).toHaveClass(/decoration-dashed/);
  await capture(page, 'praticar-cores-1280');
  await checkAxeAndScroll(page, 'Praticar com cores');

  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, 'praticar-cores-390');
  await word(page, 'nurse').click();
  await expect(panel(page)).toBeVisible();
  await capture(page, 'praticar-gaveta-390');
  expect(await axeViolations(page), 'gaveta').toEqual([]);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1280, height: 800 });

  await toggle(page).click();
  await expect(page.locator('[data-word]')).toHaveCount(0);
  await page.reload();
  await expect(toggle(page)).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('[data-word]')).toHaveCount(0);
  await toggle(page).click();

  await page.goto(unravelUrl(id));
  await expect(page.locator('[data-word]')).toHaveCount(4);
  await capture(page, 'desvendar-cores-1280');
  await checkAxeAndScroll(page, 'Desvendar com cores');
  await word(page, 'Oliver').focus();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toContainText('Oliver'.toLowerCase());
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, 'desvendar-cores-390');
});

test('agrupar pelo quadro: depois da releitura do servidor, cores, contas e foco continuam certos', async ({
  page,
}) => {
  await login(page);
  const id = await createText(page, 'Oliver Grant', { body: BODY });
  await uploadAudio(page, id);
  await patchSentences(
    'Oliver Grant',
    0,
    Array.from({ length: 5 }, (_, index) => ({ timing: [index * 1200, index * 1200 + 1100], translation: 'Eu sou.' })),
  );
  await page.goto(practiceUrl(id));
  const legend = page.getByRole('region', { name: 'Neste texto' });
  const row = (name: string) => legend.getByRole('listitem').filter({ hasText: name });
  await word(page, 'British').click();
  await panel(page).getByRole('button', { name: 'Conhecida' }).click();
  await page.keyboard.press('Escape');
  await expect(row('conhecida')).toContainText('1');

  await word(page, 'Wales').click();
  await panel(page)
    .getByRole('button', { name: /Agrupar com/ })
    .click();
  const dialog = page.getByRole('dialog', { name: /Agrupar/ });
  await dialog.getByRole('textbox').fill('british');
  // A releitura que vem depois de o servidor confirmar o grupo.
  const reread = page.waitForResponse(
    (response) => response.url().includes('/_serverFn/') && response.request().method() === 'GET',
  );
  await dialog.getByRole('button', { name: /^british/ }).click();
  await reread;
  await expect(panel(page)).toHaveCount(0);
  await expect(word(page, 'Wales')).toBeFocused();
  await expect(word(page, 'Wales')).not.toHaveClass(/decoration-(solid|dashed|dotted)/);
  await page.reload();
  await expect(word(page, 'Wales')).not.toHaveClass(/decoration-(solid|dashed|dotted)/);
  await word(page, 'Wales').click();
  await expect(panel(page)).toContainText('wales · forma de british');
  await expect(panel(page).getByRole('button', { name: 'Conhecida' })).toHaveAttribute('aria-pressed', 'true');
});

type Stats = { swaps: number[]; longTasks: number[]; frames: number[]; lights: number };

async function startMeasuring(page: Page) {
  await page.evaluate(() => {
    const stats: Stats = { swaps: [], longTasks: [], frames: [], lights: 0 };
    (window as unknown as { __stats: Stats }).__stats = stats;
    let started = 0;
    const current = () =>
      document.querySelector('[data-sentence][aria-current="true"], [data-sentence] [aria-current]');
    let lit = current();
    window.addEventListener(
      'pointerdown',
      () => {
        started = performance.now();
      },
      true,
    );
    new MutationObserver(() => {
      const now = current();
      if (now === lit) return;
      lit = now;
      stats.lights += 1;
      if (started === 0) return;
      const from = started;
      started = 0;
      requestAnimationFrame(() => requestAnimationFrame(() => stats.swaps.push(performance.now() - from)));
    }).observe(document.body, { attributes: true, attributeFilter: ['aria-current'], subtree: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) stats.longTasks.push(entry.duration);
    }).observe({ type: 'longtask' });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) stats.frames.push(entry.duration);
    }).observe({ type: 'long-animation-frame' });
  });
}

const percentile = (values: number[], p: number) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? 0;

// O mesmo roteiro nos dois modos: pulos pela barra e o karaokê andando sozinho.
async function measure(page: Page) {
  await startMeasuring(page);
  // Com 500 frases cada trecho da barra tem menos de um pixel: o toque vai direto ao botão dele.
  const jump = (n: number) =>
    page.locator(`[data-track="${n - 1}"]`).evaluate((track: HTMLElement) => {
      track.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      track.click();
    });
  for (const n of [150, 420, 90, 3, 499, 260, 320, 10, 475, 40]) {
    // biome-ignore lint/performance/noAwaitInLoops: cada pulo é medido sozinho
    await jump(n);
    await expect.poll(async () => (await audioState(page)).paused).toBe(false);
  }
  await jump(1);
  await expect.poll(async () => (await audioState(page)).at, { timeout: 15_000, intervals: [100] }).toBeGreaterThan(5);
  await playBtn(page).click();
  const result = await page.evaluate(() => (window as unknown as { __stats: Stats }).__stats);
  return {
    pulos: result.swaps.length,
    frasesAcesas: result.lights,
    medianaMs: Math.round(percentile(result.swaps, 0.5)),
    p95Ms: Math.round(percentile(result.swaps, 0.95)),
    tarefasLongas: result.longTasks.length,
    maiorTarefaMs: Math.round(Math.max(0, ...result.longTasks)),
    quadrosLongos: result.frames.length,
  };
}

// Salvar 6.000 palavras passa dos prazos padrão do `createText`.
async function makeLongText(page: Page, title: string) {
  await page.goto('/textos/novo');
  await page.getByRole('textbox', { name: 'Título' }).fill(title);
  await page.getByRole('textbox', { name: 'Texto completo' }).fill(LONGO.join(' '));
  await page.getByRole('button', { name: 'Dividir em frases' }).click();
  await page.getByRole('button', { name: 'Salvar' }).click({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/editar$/, { timeout: 90_000 });
  await expect(page.getByRole('status')).toHaveText('Salvo', { timeout: 90_000 });
  const id = /textos\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
  // Áudio bem mais longo que as marcas (8 s): o pulo para a frase 500 não chega ao fim dele no meio da medida.
  await uploadAudio(page, id, longMp3('marcacao-1.mp3', 4));
  await patchSentences(
    title,
    0,
    TIMINGS.map((timing) => ({ timing, translation: 'Tradução.' })),
  );
  return id;
}

test('C-11: com 500 frases, o karaokê com cores não engasga e as palavras não se redesenham', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await makeLongText(page, 'Quinhentas frases');

  const results: Record<string, Awaited<ReturnType<typeof measure>>> = {};
  for (const colors of ['off', 'on'] as const) {
    // biome-ignore lint/performance/noAwaitInLoops: um modo de cada vez
    await page.context().addCookies([{ name: 'word-colors', value: colors, url: new URL(page.url()).origin }]);
    await page.goto(practiceUrl(id));
    await expectReady(page);
    await expect(page.locator('[data-word]')).toHaveCount(colors === 'on' ? FRASES * PALAVRAS : 0);
    // Marca os nós das palavras: os mesmos têm de estar lá depois de o karaokê passar por elas.
    await page.evaluate(() => {
      for (const node of document.querySelectorAll('[data-word]')) (node as HTMLElement).dataset.mesmo = '';
    });
    results[colors] = await measure(page);
    await expect(page.locator('[data-word][data-mesmo]')).toHaveCount(colors === 'on' ? FRASES * PALAVRAS : 0);
  }
  test.info().annotations.push({ type: '500 frases', description: JSON.stringify(results) });
  // A fila verde não mostra a saída: a medida vai junto das capturas, quando pedidas.
  const dir = process.env.CAPTURAS;
  if (dir !== undefined) writeFileSync(`${dir}/medida-500-frases.json`, JSON.stringify(results));
  // Sem isto, um medidor que não visse nada daria mediana, p95 e maior tarefa zero.
  for (const result of [results.off, results.on]) {
    // Os dez pulos e a volta ao começo (o clique de pausar às vezes conta mais um), e muitas frases andando sozinhas.
    expect(result?.pulos, 'pulos medidos').toBeGreaterThanOrEqual(11);
    expect(result?.frasesAcesas, 'frases acesas').toBeGreaterThan(50);
  }
  // Folga para a máquina do CI: na local, com cores, a mediana fica perto de 90 ms, o p95 de 160 e a maior tarefa de 90.
  expect(results.on?.medianaMs, 'mediana do pulo com cores').toBeLessThan(220);
  expect(results.on?.p95Ms, 'p95 do pulo com cores').toBeLessThan(350);
  expect(results.on?.maiorTarefaMs, 'maior tarefa longa com cores').toBeLessThan(300);
});

const cardSentences = async () => [
  ...new Set(((await readCardRows()) as { sentence_id: string }[]).map((row) => row.sentence_id)),
];
// O que não pode andar quando a oferta aparece: o quadro e os botões dele.
const places = async (page: Page) => ({
  panel: await panel(page).boundingBox(),
  learning: await panel(page).getByRole('button', { name: 'Aprendendo' }).boundingBox(),
  listen: await panel(page).getByRole('button', { name: 'Ouvir desta frase' }).boundingBox(),
});

for (const size of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`4.7 C-06: a ${size.width}px, "Aprendendo" oferece a frase tocada, e não a que soa`, async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(/Failed to load resource|Failed to fetch|net::ERR/);
    await page.setViewportSize(size);
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const title = `Oferta na leitura ${size.width}`;
    const id = await createText(page, title, { body: BODY });
    await uploadAudio(page, id);
    await patchSentences(
      title,
      0,
      Array.from({ length: 5 }, (_, index) => ({ timing: [index * 1500, index * 1500 + 1400] })),
    );
    await page.goto(practiceUrl(id));
    await expectReady(page);
    await expect(word(page, 'Oliver')).toHaveClass(/decoration-solid/);
    // Toca a terceira frase e abre uma palavra da quarta: nem a primeira, nem a que soa.
    await page.locator('[data-track="2"]').click();
    await word(page, 'Wales').click();
    await expect(panel(page)).toBeVisible();
    await animationsSettled(page);
    const add = panel(page).getByRole('button', { name: 'Adicionar a frase aos cards' });
    await expect(add).toHaveCount(0);
    const before = await places(page);
    await panel(page).getByRole('button', { name: 'Aprendendo' }).click();
    await expect(add).toBeVisible();
    await animationsSettled(page);
    expect(await places(page)).toEqual(before);
    expect((await add.boundingBox())?.height).toBeGreaterThanOrEqual(size.width < 621 ? 44 : 30);

    // C-07: sem rede a palavra continua "Aprendendo" e dá para tentar de novo.
    await page.route('**/_serverFn/**', (route) =>
      route.request().postData()?.includes('sentenceId') ? route.abort() : route.continue(),
    );
    await add.click();
    await expect(panel(page).getByText('Não foi possível adicionar.')).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Aprendendo' })).toHaveAttribute('aria-pressed', 'true');
    await page.unroute('**/_serverFn/**');
    await panel(page).getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(panel(page).getByRole('button', { name: 'Frase nos cards' })).toBeFocused();
    expect(await cardSentences()).toEqual([await sentenceId(title, 3)]);
    await capture(page, `quadro-nos-cards-${size.width}`);

    // Já nos cards: reabrir e escolher de novo não oferece.
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await word(page, 'Welsh').click();
    await panel(page).getByRole('button', { name: 'Aprendendo' }).click();
    await expect(panel(page).getByRole('button', { name: 'Aprendendo' })).toHaveAttribute('aria-pressed', 'true');
    await expect(add).toHaveCount(0);
  });
}

test('4.7 C-06: no Desvendar a oferta vale para a frase da tela', async ({ page }) => {
  await login(page);
  const title = 'Oferta no Desvendar';
  const id = await createText(page, title, { body: BODY });
  await page.goto(unravelUrl(id, 4));
  await word(page, 'Wales').click();
  await panel(page).getByRole('button', { name: 'Aprendendo' }).click();
  await panel(page).getByRole('button', { name: 'Adicionar a frase aos cards' }).click();
  await expect(panel(page).getByRole('button', { name: 'Frase nos cards' })).toBeFocused();
  expect(await cardSentences()).toEqual([await sentenceId(title, 3)]);
});
