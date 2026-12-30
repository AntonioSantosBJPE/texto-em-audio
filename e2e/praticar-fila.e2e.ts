import type { Page } from '@playwright/test';
import type { AudioFixture } from './support/audio-files';
import { login } from './support/auth';
import { countListens, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { fillQueueStorage, storageNotice } from './support/notice';
import { audioState, colorsOff, counter, expectReady, playBtn, practiceUrl, sentenceBtn } from './support/practice';
import { createSecondUser, removeSecondUser, SECOND_USER } from './support/second-user';
import { SHORT_AUDIO, SHORT_CLIPS, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;
const isListen = (route: { request: () => { postData: () => string | null } }) =>
  route.request().postData()?.includes('listenedAt') === true;

// Com a rede fora só para o envio da escuta: o resto do app segue (o áudio e o texto já estão na tela).
const cutListens = (page: Page) =>
  page.route('**/_serverFn/**', (route) => (isListen(route) ? route.abort('failed') : route.continue()));
const restoreListens = (page: Page) => page.unroute('**/_serverFn/**');
const comesBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')));

// Com o áudio curto a passada inteira a 1,25× leva ~2,4 s. Quem pede outras marcas traz o áudio em que elas cabem.
async function openAndFinishPass(
  page: Page,
  title: string,
  { clips, audio }: { clips: [number, number][]; audio: AudioFixture | true } = {
    clips: SHORT_CLIPS,
    audio: SHORT_AUDIO,
  },
) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await unravelText(page, title, clips, audio);
  await cutListens(page);
  await page.goto(practiceUrl(id));
  await expectReady(page);
  await page.keyboard.press('+');
  await playBtn(page).click();
  await expect(playBtn(page)).toHaveAccessibleName('Pausar');
  await expect(playBtn(page)).toHaveAccessibleName('Tocar', { timeout: 20_000 });
  return id;
}

test.describe('C-03: a fila de escutas no aparelho', () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    test(`armazenamento cheio em ${viewport.width} px: avisa sem mover o texto e some depois do envio`, async ({
      page,
      consoleGuard,
    }) => {
      consoleGuard.allow(FAILED);
      await page.setViewportSize(viewport);
      await fillQueueStorage(page);
      await openAndFinishPass(page, 'Fila sem espaço');
      const notice = storageNotice(page);
      await expect(notice).toContainText('as escutas');
      const withNotice = await sentenceBtn(page, 1).boundingBox();

      await restoreListens(page);
      await comesBack(page);
      await expect(notice).toHaveCount(0, { timeout: 40_000 });
      expect(await sentenceBtn(page, 1).boundingBox()).toEqual(withNotice);
      expect(await countListens('Fila sem espaço')).toBe(1);
    });
  }

  test('a faixa ao lado do aviso de armazenamento deixa clicar na frase', async ({ page, consoleGuard }) => {
    consoleGuard.allow(FAILED);
    await page.setViewportSize({ width: 1280, height: 800 });
    await fillQueueStorage(page);
    // Sem as cores, o clique é no botão da frase (com elas, o meio da frase abre a palavra).
    await colorsOff(page);
    // Texto longo o bastante para haver frase na altura do aviso, que só ocupa o meio da largura.
    const long: [number, number][] = Array.from({ length: 150 }, (_, index) => [index * 50, index * 50 + 40]);
    // Aqui o áudio é o de 8,3 s: as 150 frases precisam caber nele sem encurtar cada uma.
    await openAndFinishPass(page, 'Fila sem espaço e texto longo', { clips: long, audio: true });
    const box = await storageNotice(page).locator('> div').boundingBox();
    if (!box) throw new Error('aviso sem caixa');
    const beside = await page.locator('[data-sentence]').evaluateAll((nodes, notice) => {
      for (const [index, node] of nodes.entries()) {
        const rect = node.getClientRects()[0];
        if (!rect) continue;
        const [x, y] = [rect.x + rect.width / 2, rect.y + rect.height / 2];
        const outside = rect.x + rect.width < notice.x || rect.x > notice.x + notice.width;
        if (outside && y > notice.y && y < notice.y + notice.height) return { index, x, y };
      }
      return null;
    }, box);
    if (!beside) throw new Error('precisa haver uma frase ao lado do aviso');
    // Clique no ponto, como o de uma pessoa: o `click` do localizador rola a frase até sair de trás do que a tampa.
    await page.mouse.click(beside.x, beside.y);
    await expect(page.locator('[data-sentence]').nth(beside.index)).toHaveAttribute('aria-current', 'true');
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
  });

  test('sem rede a escuta sobe no contador, sobrevive a recarregar e vai uma vez só quando a rede volta', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    const id = await openAndFinishPass(page, 'Fila sem rede');
    await expect(counter(page)).toHaveText(/^1\s*escuta/);
    expect(await countListens('Fila sem rede')).toBe(0);

    // Recarregar com a fila cheia: o contador ainda conta a escuta guardada, e o servidor segue sem ela.
    await page.reload();
    await expectReady(page);
    await expect(counter(page)).toHaveText(/^1\s*escuta/);
    expect(await countListens('Fila sem rede')).toBe(0);

    await restoreListens(page);
    await comesBack(page);
    await expect.poll(() => countListens('Fila sem rede'), { timeout: 10_000 }).toBe(1);

    // Já no servidor: abrir de novo mostra 1 (nem 0 nem 2) e o banco segue com uma só.
    await page.goto(practiceUrl(id));
    await expectReady(page);
    await expect(counter(page)).toHaveText(/^1\s*escuta/);
    expect(await countListens('Fila sem rede')).toBe(1);
    expect((await audioState(page)).paused).toBe(true);
  });

  test('outra conta no mesmo aparelho não envia a fila da anterior; a dona envia ao voltar', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await removeSecondUser();
    createSecondUser();
    const sentListens: string[] = [];
    page.on('request', (request) => {
      if (request.postData()?.includes('listenedAt') === true) sentListens.push(request.url());
    });
    try {
      await openAndFinishPass(page, 'Fila de outra conta');
      await expect(counter(page)).toHaveText(/^1\s*escuta/);
      expect(await countListens('Fila de outra conta')).toBe(0);

      // Sai pelo Ajustes (a rede segue fora) e entra a segunda conta; só então a rede volta.
      await page.goto('/ajustes');
      await page.getByRole('button', { name: 'Sair' }).click();
      await expect(page).toHaveURL(/\/login$/);
      // O limite de tentativas é por endereço: a segunda conta entra por outro.
      await page.setExtraHTTPHeaders({ 'x-forwarded-for': '10.250.250.9' });
      await page.goto('/login');
      await page.getByLabel('E-mail').fill(SECOND_USER.email);
      await page.getByLabel('Senha', { exact: true }).fill(SECOND_USER.password);
      await page.getByRole('button', { name: 'Entrar' }).click();
      await page.waitForURL((url) => !url.pathname.startsWith('/login'));
      await page.waitForLoadState('networkidle');
      const beforeReturn = sentListens.length;
      await restoreListens(page);
      await comesBack(page);
      // A fila da primeira conta não sai por esta sessão: a prova é o que o banco continua sem.
      await page.reload();
      await expect(page).not.toHaveURL(/\/login/);
      await page.waitForLoadState('networkidle');
      // Nenhuma tentativa de envio saiu depois que a rede voltou, com a segunda conta aberta.
      await comesBack(page);
      await page.waitForLoadState('networkidle');
      expect(sentListens.length, 'envios da fila alheia').toBe(beforeReturn);
      expect(await countListens('Fila de outra conta')).toBe(0);

      // A dona volta e a fila dela sai sozinha, ao entrar.
      await page.goto('/ajustes');
      await page.getByRole('button', { name: 'Sair' }).click();
      await expect(page).toHaveURL(/\/login$/);
      await login(page);
      await expect.poll(() => countListens('Fila de outra conta'), { timeout: 10_000 }).toBe(1);
    } finally {
      await removeSecondUser();
    }
  });

  test('conta trocada em outra aba: a escuta da fila não se perde e vai quando a dona volta', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await removeSecondUser();
    createSecondUser();
    const queued = () =>
      page.evaluate(() =>
        Object.keys(window.localStorage)
          .filter((key) => key.startsWith('tea.listen-queue.v1.'))
          .reduce((sum, key) => sum + (JSON.parse(window.localStorage.getItem(key) ?? '[]') as unknown[]).length, 0),
      );
    try {
      await openAndFinishPass(page, 'Fila com troca em outra aba');
      await expect(counter(page)).toHaveText(/^1\s*escuta/);
      expect(await queued()).toBe(1);

      // Outra aba, mesmo navegador (mesmo cookie): sai da primeira conta e entra a segunda.
      const other = await context.newPage();
      // A outra aba também abre como a primeira conta: sem isto ela mesma entregaria a fila (com a sessão certa).
      await cutListens(other);
      await other.setExtraHTTPHeaders({ 'x-forwarded-for': '10.250.250.10' });
      await other.goto('/ajustes');
      await other.getByRole('button', { name: 'Sair' }).click();
      await expect(other).toHaveURL(/\/login$/);
      await other.goto('/login');
      await other.getByLabel('E-mail').fill(SECOND_USER.email);
      await other.getByLabel('Senha', { exact: true }).fill(SECOND_USER.password);
      await other.getByRole('button', { name: 'Entrar' }).click();
      await other.waitForURL((url) => !url.pathname.startsWith('/login'));

      // A primeira aba ainda acha que é a primeira conta; a rede volta e ela tenta enviar com o cookie da segunda.
      await restoreListens(page);
      await comesBack(page);
      await page.waitForLoadState('networkidle');
      await expect.poll(queued).toBe(1);
      expect(await countListens('Fila com troca em outra aba')).toBe(0);

      // A dona volta (na outra aba) e esta aba, recarregada, entrega o que guardou.
      await other.goto('/ajustes');
      await other.getByRole('button', { name: 'Sair' }).click();
      await expect(other).toHaveURL(/\/login$/);
      await login(other);
      await page.reload();
      await expect.poll(() => countListens('Fila com troca em outra aba'), { timeout: 10_000 }).toBe(1);
      await expect.poll(queued).toBe(0);
    } finally {
      await removeSecondUser();
    }
  });
});
