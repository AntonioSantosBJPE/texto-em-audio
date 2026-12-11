import type { Page } from '@playwright/test';
import { readTimings, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { enterMarking, mainButton, prepare, waitAudio } from './support/marking';

const THREE: [number, number][] = [
  [0, 1200],
  [1200, 3600],
  [3600, 5700],
];

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Conta os cliques que chegam ao botão principal: é como o teste sabe que o clique que sobra do toque já aconteceu.
const countClicks = (page: Page) =>
  page.evaluate(() => {
    const box = window as unknown as { __clicks: number };
    box.__clicks = 0;
    document.addEventListener(
      'click',
      (event) => {
        if ((event.target as HTMLElement).closest('#mark-main')) box.__clicks += 1;
      },
      true,
    );
  });
const clicks = (page: Page) => page.evaluate(() => (window as unknown as { __clicks: number }).__clicks);

async function center(page: Page) {
  const box = await mainButton(page).boundingBox();
  return { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 };
}

type Pointer = {
  // Desce e solta com o botão (ou o dedo) parado no lugar; `held` roda entre os dois.
  press: (page: Page, held: () => Promise<void>) => Promise<void>;
};

const mouse: Pointer = {
  async press(page, held) {
    const at = await center(page);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await held();
    await page.mouse.up();
  },
};
// O dedo desce, fica e solta: pelo CDP, para o teste ter o que olhar com o dedo ainda na tela.
const touch: Pointer = {
  async press(page, held) {
    const at = await center(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await held();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  },
};

// Três frases já marcadas; a pessoa continua da quarta e marca a última com o ponteiro. O instante vale no toque; o clique
// que sobra do mesmo toque não pode salvar no lugar do botão; salvar de propósito vale no clique.
async function lastSentence(page: Page, pointer: Pointer, title: string) {
  await prepare(page, title, THREE);
  await enterMarking(page, /Continuar da frase 4/);
  await page.getByRole('button', { name: '1×' }).click();
  await countClicks(page);

  // Continuar vale no clique: com o ponteiro apertado ainda é "Continuar".
  await pointer.press(page, async () => {
    await expect(mainButton(page)).toContainText('Continuar da frase 4');
  });
  await expect(mainButton(page)).toContainText('Fim da frase 4');
  await expect.poll(() => clicks(page)).toBe(1);

  await waitAudio(page, 7.9);
  await pointer.press(page, async () => {
    // Quem usa o mouse segura o botão: a marca já valeu e o botão já virou "Salvar marcações".
    await expect(mainButton(page)).toContainText('Salvar marcações');
    await expect(mainButton(page)).toBeEnabled();
  });
  await expect(mainButton(page)).toContainText('Salvar marcações');
  await expect.poll(() => clicks(page)).toBe(2);
  // O clique que sobrou chegou e não salvou: continua na marcação e o banco segue sem a quarta.
  await expect(page).toHaveURL(/modo=marcar/);
  expect((await readTimings(title))[3]).toEqual([null, null]);

  // Agora, de propósito: o clique salva e sai.
  await pointer.press(page, async () => {
    await expect(mainButton(page)).toContainText('Salvar marcações');
  });
  await expect(page).not.toHaveURL(/modo=marcar/);
  await expect.poll(async () => (await readTimings(title))[3]?.[0]).not.toBeNull();
}

test.describe('o ponteiro no botão principal (mouse)', () => {
  test('marcar vale na descida; Salvar marcações só no clique, e o clique que sobra não salva', async ({ page }) => {
    await lastSentence(page, mouse, 'Ponteiro mouse');
  });

  test('Enter segurado marca uma frase só', async ({ page }) => {
    await prepare(page, 'Enter segurado');
    await enterMarking(page);
    await page.getByRole('button', { name: '1×' }).click();
    await mainButton(page).focus();
    await page.keyboard.press('Enter');
    await waitAudio(page, 1.3);
    // As repetições do teclado chegam como novas descidas da mesma tecla; uma marca só passa se tiver 200 ms de frase, por
    // isso o ritmo aqui é o de uma repetição a cada 260 ms (a real é mais rápida, e o resto cairia na mesma regra).
    for (let repeat = 0; repeat < 5; repeat++) {
      // biome-ignore lint/performance/noAwaitInLoops: cada repetição segue a anterior, como o teclado
      await page.keyboard.down('Enter');
      await page.waitForTimeout(260);
    }
    await page.keyboard.up('Enter');
    await expect(page.getByText('1/4 frases marcadas').locator('visible=true')).toBeVisible();
  });
});

test.describe('o toque no botão principal (celular)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('marcar vale no toque; Salvar marcações só no clique, e o clique que sobra não salva', async ({ page }) => {
    await lastSentence(page, touch, 'Ponteiro toque');
  });

  test('aberta direto pela URL, a marcação cabe na janela: a página não rola', async ({ page }) => {
    const id = await prepare(page, 'Sem rolagem', THREE);
    await page.goto(`/textos/${id}/editar?passo=3&modo=marcar`);
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toBeVisible();
    const sizes = () =>
      page.evaluate(() => ({
        scroll: document.scrollingElement?.scrollHeight ?? 0,
        inner: window.innerHeight,
        body: document.body.scrollHeight,
      }));
    const found = await sizes();
    // biome-ignore lint/suspicious/noConsole: a medida vai para o relatório
    console.log(`rolagem no celular: ${JSON.stringify(found)}`);
    expect(found.scroll).toBeLessThanOrEqual(found.inner);
  });

  test('aberta direto pela URL, nenhum quadro mostra o passo 3 comum antes da marcação', async ({ page }) => {
    const id = await prepare(page, 'Sem lampejo', THREE);
    await page.addInitScript(() => {
      const frames: { main: boolean; step: boolean; height: number }[] = [];
      (window as unknown as { __frames: typeof frames }).__frames = frames;
      const tick = () => {
        const visible = (node: Element | null) => node !== null && (node as HTMLElement).checkVisibility();
        frames.push({
          main: document.getElementById('mark-main') !== null,
          step: visible(document.getElementById('wizard-step-3')),
          height: document.scrollingElement?.scrollHeight ?? 0,
        });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto(`/textos/${id}/editar?passo=3&modo=marcar`);
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toBeVisible();
    const frames = await page.evaluate(
      () => (window as unknown as { __frames: { main: boolean; step: boolean; height: number }[] }).__frames,
    );
    // biome-ignore lint/suspicious/noConsole: a medida vai para o relatório
    console.log(
      `quadros: ${frames.length}; com o passo 3 à vista antes da marcação: ${frames.filter((f) => f.step && !f.main).length}`,
    );
    expect(frames.filter((frame) => frame.step && !frame.main)).toEqual([]);
  });
});
