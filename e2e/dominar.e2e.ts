import type { Page } from '@playwright/test';
import { type AudioFixture, shortMp3 } from './support/audio-files';
import { login } from './support/auth';
import { countListens, listenPhases, resetSettings, resetTexts, setPhase } from './support/db';
import { expect, test } from './support/fixtures';
import { boxes, buttonsUnder, fillQueueStorage, storageNotice } from './support/notice';
import {
  audioState,
  counter,
  dominateUrl,
  expectReady,
  modes,
  playBtn,
  repeatStatus,
  repeatValue,
  speedBtn,
} from './support/practice';
import { createSecondUser, removeSecondUser, SECOND_USER } from './support/second-user';
import { makeText } from './support/study';
import { CLIPS, search, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;

// O áudio de seed tem 8,3 s: a vez inteira a 1,25× leva ~7 s.
type Sound = { clips: [number, number][]; audio: AudioFixture | true };

async function open(
  page: Page,
  title: string,
  query = '',
  phase = 'mastering',
  sound: Sound = { clips: CLIPS, audio: true },
) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await unravelText(page, title, sound.clips, sound.audio);
  await setPhase(title, phase);
  await page.goto(dominateUrl(id, query));
  await expectReady(page);
  return id;
}

const faster = (page: Page) => page.keyboard.press('+');
const progress = (page: Page) => page.getByRole('status').filter({ hasText: /^Pronto/ });
const stepper = (page: Page, name: 'Mais' | 'Menos') => page.getByRole('button', { name, exact: true });

test.describe('C-10: o Dominar de ponta a ponta', () => {
  test('N = 2: duas vezes inteiras contam duas escutas com a fase do texto e param em "Pronto"', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, 'Dominar duas vezes', 'repetir=2');
    await expect(repeatStatus(page)).toHaveText('vez 1 de 2');
    await expect(counter(page)).toHaveText(/^0\s*escuta/);
    await faster(page);
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await expect(repeatStatus(page)).toHaveText('vez 2 de 2', { timeout: 15_000 });
    await expect(counter(page)).toHaveText(/^1\s*escuta/);
    await expect(progress(page)).toHaveText('Pronto: 2 de 2 vezes.', { timeout: 20_000 });
    await expect(page.getByText('+2 escutas neste texto')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ouvir mais 2 vezes' })).toBeFocused();
    await expect(counter(page)).toHaveText(/^2\s*escutas/);
    await expect.poll(() => countListens('Dominar duas vezes'), { timeout: 10_000 }).toBe(2);
    expect(await listenPhases('Dominar duas vezes')).toEqual(['mastering', 'mastering']);
    expect(await audioState(page)).toMatchObject({ paused: true, at: 0 });
    // "Ouvir mais" recomeça do zero.
    await page.getByRole('button', { name: 'Ouvir mais 2 vezes' }).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await expect(repeatStatus(page)).toHaveText('vez 1 de 2');
    await expect(playBtn(page)).toBeFocused();
  });

  test('pular para a frente chega ao fim: conta a vez, sem escuta', async ({ page }) => {
    await open(page, 'Dominar pulando', 'repetir=1');
    await faster(page);
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(progress(page)).toHaveText('Pronto: 1 de 1 vez.', { timeout: 10_000 });
    await expect(page.getByText('+0 escutas neste texto')).toBeVisible();
    await expect(counter(page)).toHaveText(/^0\s*escuta/);
    expect(await countListens('Dominar pulando')).toBe(0);
  });
});

test.describe('C-11: controles e teclado', () => {
  test('espaço, setas e - + valem com o foco em outro botão; a velocidade entra com a de Ajustes', async ({ page }) => {
    await open(page, 'Dominar teclado');
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 1×');
    await stepper(page, 'Mais').focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await audioState(page)).at).toBeCloseTo(5, 0);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await audioState(page)).at).toBeCloseTo(0, 0);
    await page.keyboard.press('+');
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 1,25×');
    await page.keyboard.press('-');
    await page.keyboard.press('-');
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 0,9×');
    await page.keyboard.press('Space');
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await page.keyboard.press('Space');
    await expect(playBtn(page)).toHaveAccessibleName('Tocar');
    // O botão focado não foi apertado pelo espaço.
    await expect(repeatValue(page)).toHaveText('5vezes');
    await page.getByRole('button', { name: 'Voltar 5 segundos' }).click();
    await page.getByRole('button', { name: 'Avançar 5 segundos' }).click();
    await expect.poll(async () => (await audioState(page)).at).toBeGreaterThan(4);
  });
});

test.describe('C-12: modo e valor na URL', () => {
  test('+ e − escrevem na URL, recarregar mantém, e Voltar sai do Dominar', async ({ page }) => {
    const id = await open(page, 'Dominar na URL');
    await page.goto(`/textos/${id}`);
    await page.getByRole('link', { name: 'Continuar dominando' }).click();
    await expectReady(page);
    await stepper(page, 'Mais').click();
    await stepper(page, 'Mais').click();
    await expect(repeatValue(page)).toHaveText('7vezes');
    expect(search(page)).toMatchObject({ repetir: '7' });
    await page.getByRole('button', { name: 'X minutos' }).click();
    await expect(repeatValue(page)).toHaveText('15min');
    expect(search(page)).toEqual({ minutos: '15' });
    await stepper(page, 'Menos').click();
    await expect(repeatValue(page)).toHaveText('10min');
    await page.reload();
    await expectReady(page);
    await expect(page.getByRole('button', { name: 'X minutos' })).toHaveAttribute('aria-pressed', 'true');
    await expect(repeatValue(page)).toHaveText('10min');
    await expect(repeatStatus(page)).toHaveText('restam 10:00 · 0 vezes');
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
  });

  test('valor inválido na URL cai no padrão e a URL se corrige', async ({ page }) => {
    await open(page, 'Dominar inválido', 'repetir=99');
    await expect(repeatValue(page)).toHaveText('5vezes');
    await expect.poll(() => search(page).repetir).toBeUndefined();
    await page.goto(`${page.url().split('?')[0]}?minutos=7`);
    await expectReady(page);
    await expect(repeatValue(page)).toHaveText('5vezes');
    await expect.poll(() => search(page).minutos).toBeUndefined();
  });
});

test.describe('C-15: textos incompletos e outras contas', () => {
  test('sem áudio: aviso e "Enviar áudio"', async ({ page }) => {
    await login(page);
    const made = await makeText(page, 'Dominar sem áudio', { sentences: 2, audio: false });
    await page.goto(dominateUrl(made.id));
    await expect(page.getByRole('heading', { name: 'Este texto ainda não tem áudio' })).toBeVisible();
    await expect(page.getByText('Para ouvir no Dominar, envie o áudio.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Enviar áudio' })).toBeVisible();
    await expect(playBtn(page)).toHaveCount(0);
    await expect(modes(page).getByRole('link', { name: 'Dominar' })).toHaveAttribute('aria-current', 'page');
  });

  test('marcação parcial: toca e conta, sem aviso de marcar', async ({ page }) => {
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Dominar parcial', [[0, 600], null, null, null]);
    await page.goto(dominateUrl(id, 'repetir=1'));
    await expectReady(page);
    await expect(page.getByText(/Falta marcar/)).toHaveCount(0);
    await faster(page);
    await playBtn(page).click();
    await expect(progress(page)).toHaveText('Pronto: 1 de 1 vez.', { timeout: 20_000 });
    await expect.poll(() => countListens('Dominar parcial'), { timeout: 10_000 }).toBe(1);
  });

  test('o texto de outra conta é "não encontrado", sem nenhum dado dele', async ({ page, browser, baseURL }) => {
    await removeSecondUser();
    createSecondUser();
    try {
      const id = await open(page, 'Dominar segredo');
      const context = await browser.newContext({
        baseURL: baseURL ?? '',
        locale: 'pt-BR',
        extraHTTPHeaders: { 'x-forwarded-for': '10.250.250.9' },
      });
      try {
        const other = await context.newPage();
        await other.goto('/login');
        await other.getByLabel('E-mail').fill(SECOND_USER.email);
        await other.getByLabel('Senha', { exact: true }).fill(SECOND_USER.password);
        await other.getByRole('button', { name: 'Entrar' }).click();
        await other.waitForURL((url) => !url.pathname.startsWith('/login'));
        await other.goto(dominateUrl(id));
        await expect(other.getByText('Texto não encontrado')).toBeVisible();
        await expect(other.getByText('Dominar segredo')).toHaveCount(0);
        await expect(playBtn(other)).toHaveCount(0);
      } finally {
        await context.close();
      }
    } finally {
      await removeSecondUser();
    }
  });
});

test.describe('C-16: falha e demora', () => {
  // Do Desvendar para o Dominar pelo seletor de modos: a primeira chamada da navegação é a da sessão (beforeLoad); a
  // seguinte é a do texto.
  async function goToDominate(page: Page, title: string, behave: (calls: number) => 'pass' | 'fail' | 'wait') {
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, title, CLIPS);
    await page.goto(`/textos/${id}/desvendar`);
    await expect(modes(page)).toBeVisible();
    let calls = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/_serverFn/**', async (route) => {
      calls += 1;
      const what = behave(calls);
      if (what === 'fail') return route.abort('failed');
      if (what === 'wait') await gate;
      return route.continue().catch(() => undefined);
    });
    await modes(page).getByRole('link', { name: 'Dominar' }).click();
    return { release, unroute: () => page.unroute('**/_serverFn/**') };
  }

  test('o texto falhando: aviso com "Tentar de novo" que funciona, nunca tela vazia', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    const { unroute } = await goToDominate(page, 'Dominar que falha', (calls) => (calls === 1 ? 'pass' : 'fail'));
    await expect(page.getByText('Não foi possível carregar o texto')).toBeVisible();
    await expect(page.getByRole('main')).not.toBeEmpty();
    await unroute();
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expectReady(page);
  });

  test('o texto demorando: o esqueleto ocupa o lugar e, ao chegar, a tela aparece', async ({ page }) => {
    const { release } = await goToDominate(page, 'Dominar que demora', (calls) => (calls === 1 ? 'pass' : 'wait'));
    const loading = page.getByRole('status', { name: 'Carregando o texto' });
    await expect(loading).toBeVisible();
    release();
    await expectReady(page);
    await expect(loading).toHaveCount(0);
  });

  test('o áudio falhando: aviso, a tela segue e "Tentar de novo" toca', async ({ page, consoleGuard }) => {
    consoleGuard.allow(FAILED);
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Dominar áudio que falha', CLIPS);
    await page.route('**/_serverFn/**', (route) =>
      route.request().postData()?.includes('variantIds') === true ? route.abort('failed') : route.continue(),
    );
    await page.goto(dominateUrl(id));
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Não foi possível tocar. Confira a conexão.');
    await expect(stepper(page, 'Mais')).toBeVisible();
    await page.unroute('**/_serverFn/**');
    await alert.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await expect(alert).toHaveCount(0);
  });
});

// 5 s (vez de ~4 s a 1,25×): sobra tempo para medir os controles durante a segunda vez.
const FIVE_SECONDS: Sound = {
  audio: shortMp3('exemplo-1.mp3', 'marcacao-1.mp3', 5),
  clips: [
    [0, 400],
    [1000, 2000],
    [2600, 3600],
    [3900, 4900],
  ],
};

for (const width of [390, 320]) {
  test(`armazenamento cheio em ${width}×568: o aviso entra e sai sem mover nem tampar os controles`, async ({
    page,
    consoleGuard,
  }) => {
    test.setTimeout(90_000);
    consoleGuard.allow(FAILED);
    await page.setViewportSize({ width, height: 568 });
    await fillQueueStorage(page);
    let holding = true;
    await page.route('**/_serverFn/**', (route) =>
      holding && route.request().postData()?.includes('listenedAt') ? route.abort('failed') : route.continue(),
    );
    // Duas vezes: a primeira deixa a escuta na memória e os controles continuam na tela durante a segunda.
    await open(page, 'Dominar sem espaço', 'repetir=2', 'mastering', FIVE_SECONDS);
    const controls = () => boxes([playBtn(page), speedBtn(page), stepper(page, 'Mais'), stepper(page, 'Menos')]);
    await faster(page);
    const before = await controls();
    await playBtn(page).click();
    await expect(repeatStatus(page)).toHaveText('vez 2 de 2', { timeout: 15_000 });
    const notice = storageNotice(page);
    await expect(notice).toBeVisible();
    const after = await controls();
    expect(after).toEqual(before);
    await expect(notice).toBeInViewport({ ratio: 1 });
    expect(await buttonsUnder(page, notice)).toEqual([]);
    await page.screenshot({ path: `test-results/aviso-dominar-${width}.png` });
    // As medidas acima foram com o áudio ainda tocando.
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');

    holding = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(notice).toHaveCount(0, { timeout: 40_000 });
    expect(await controls()).toEqual(after);
  });
}
