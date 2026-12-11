import type { Page } from '@playwright/test';
import { readTimings, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioSeconds, BLOCK_ENDS, enterMarking, mainButton, prepare, waitAudio } from './support/marking';

const ALLOW = /Failed to load resource|net::ERR|MEDIA_ELEMENT_ERROR|Failed to fetch/;

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const count = (page: Page, marked: number, total = 4) =>
  expect(page.getByText(`${marked}/${total} frases marcadas`).locator('visible=true')).toBeVisible();

test.describe('C-11: marcar com o espaço do começo ao fim', () => {
  test('enviar, marcar tudo, salvar, recarregar e ver os tempos; a lista deixa de dizer "falta marcação"', async ({
    page,
  }) => {
    await prepare(page, 'Tudo marcado');
    await page.goto('/textos');
    await expect(page.getByRole('listitem').filter({ hasText: 'Tudo marcado' })).toContainText('Incompleto');
    await page.goBack();
    await page.reload();
    await enterMarking(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 1.3);
    await page.keyboard.press('Space');
    await waitAudio(page, 3.7);
    await page.keyboard.press('Space');
    await waitAudio(page, 5.8);
    await page.keyboard.press('Space');
    // A última frase fecha sozinha no fim do áudio.
    await expect(page.getByText('Todas as frases marcadas. Ouça alguns trechos para conferir e salve.')).toBeVisible({
      timeout: 15_000,
    });
    await count(page, 4);
    await page.getByRole('button', { name: 'Salvar marcações' }).click();
    await expect(page).not.toHaveURL(/modo=marcar/);
    await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();

    await page.reload();
    await count(page, 4);
    const times = await readTimings('Tudo marcado');
    times.forEach(([, end], index) => {
      expect(Math.abs((end ?? 0) - (BLOCK_ENDS[index] ?? 0)), `fim da frase ${index + 1}`).toBeLessThan(300);
    });
    expect(times[0]?.[0]).toBe(0);
    await page.goto('/textos');
    await expect(page.getByRole('listitem').filter({ hasText: 'Tudo marcado' })).not.toContainText('Incompleto');
  });
});

test.describe('C-12: cada marca cai no instante do toque menos o desconto', () => {
  test('a 0,75× e a 1×, por espaço e por clique, com folga de 100 ms (medido no navegador, áudio de blocos conhecidos)', async ({
    page,
  }) => {
    await prepare(page, 'Medida');
    await enterMarking(page);
    // O instante de cada toque é lido no mesmo momento em que ele chega à página (fase de captura), com a velocidade.
    await page.evaluate(() => {
      const el = (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0];
      const taps: { t: number; rate: number }[] = [];
      (window as unknown as { __taps: typeof taps }).__taps = taps;
      const record = () => taps.push({ t: el?.currentTime ?? 0, rate: el?.playbackRate ?? 1 });
      window.addEventListener(
        'keydown',
        (event) => {
          if (event.code === 'Space' && !event.repeat) record();
        },
        true,
      );
      window.addEventListener(
        'pointerdown',
        (event) => {
          if ((event.target as HTMLElement).closest('#mark-main')) record();
        },
        true,
      );
    });
    await page.keyboard.press('Space'); // começa (a 0,75×)
    await waitAudio(page, 1.35);
    await page.keyboard.press('Space');
    await waitAudio(page, 3.75);
    await mainButton(page).click(); // por clique: vale quando o dedo desce
    await page.getByRole('button', { name: '1×' }).click();
    await waitAudio(page, 5.85);
    await page.keyboard.press('Space');
    await expect(page.getByText('Todas as frases marcadas.')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Salvar marcações' }).click();
    await expect(page).not.toHaveURL(/modo=marcar/);

    const taps = await page.evaluate(() => (window as unknown as { __taps: { t: number; rate: number }[] }).__taps);
    // O primeiro toque começou; os três seguintes marcaram (o último é o "Salvar marcações").
    const marks = taps.slice(1, 4);
    expect(marks.map((tap) => tap.rate)).toEqual([0.75, 0.75, 1]);
    const times = await readTimings('Medida');
    const drift = marks.map((tap, index) => {
      const expected = tap.t * 1000 - 150 * tap.rate;
      return Math.round(((times[index]?.[1] ?? 0) - expected) * 10) / 10;
    });
    // biome-ignore lint/suspicious/noConsole: a medição vai para o tasks.md
    console.log(`C-12 desvio por marca (ms): ${drift.join(', ')}`);
    for (const value of drift) expect(Math.abs(value)).toBeLessThanOrEqual(100);
  });
});

test.describe('C-13: espaço com o foco em outro botão', () => {
  test('marca uma vez e não aciona o botão; segurar e toque duplo contam uma vez', async ({ page }) => {
    await prepare(page, 'Espaço');
    await enterMarking(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: /^Fim da frase 1/ })).toBeVisible();
    // O foco está no "Pausar": se o espaço o acionasse, o áudio pararia.
    await page.getByRole('button', { name: 'Pausar' }).focus();
    await waitAudio(page, 1.3);
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await count(page, 1);
    expect(await page.evaluate(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.paused)).toBe(
      false,
    );
    await expect(page.getByRole('button', { name: /^Fim da frase 2/ })).toBeVisible();
    // Toque duplo: o segundo cai a menos de 0,2 s da frase e não marca.
    await waitAudio(page, 3.7);
    await page.keyboard.press('Space');
    await page.keyboard.press('Space');
    await count(page, 2);
  });

  test('com um diálogo aberto o espaço não marca nem começa', async ({ page }) => {
    await prepare(page, 'Diálogo', [
      [0, 1200],
      [1200, 3600],
    ]);
    await enterMarking(page, 'Continuar da frase 3');
    await page.getByRole('button', { name: 'Recomeçar' }).first().click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.keyboard.press('z');
    await count(page, 2);
    await page.keyboard.press('Space');
    // O espaço pode ter acionado o "Cancelar" focado do próprio diálogo; o que não pode é marcar, começar ou desfazer.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toBeHidden();
    await count(page, 2);
    // Abre parado no início da frase 3 (3,6 s) e continua ali: o espaço não começou nada.
    expect(await audioSeconds(page)).toBeCloseTo(3.6, 1);
    await expect(mainButton(page)).toContainText('Continuar da frase 3');
  });
});

test.describe('C-15: salvar pela metade, faltar frases, buraco e desfazer', () => {
  test('salva duas, recarrega, "Continuar da frase 3" volta ao início dela', async ({ page }) => {
    await prepare(page, 'Metade');
    await enterMarking(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 1.3);
    await page.keyboard.press('Space');
    await waitAudio(page, 3.7);
    await page.keyboard.press('Space');
    await count(page, 2);
    await page.getByRole('button', { name: 'Pausar' }).click();
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();

    await page.goto(page.url().replace(/&modo=marcar/, ''));
    await expect(page.getByRole('button', { name: 'Continuar da frase 3' })).toBeVisible();
    await enterMarking(page, 'Continuar da frase 3');
    await page.keyboard.press('Space');
    await expect.poll(() => audioSeconds(page)).toBeGreaterThanOrEqual(3.3);
    expect(await audioSeconds(page)).toBeLessThan(4.2);
  });

  test('o áudio acaba com três frases sem marca: avisa quantas, e o Z desfaz a última marcada', async ({ page }) => {
    await prepare(page, 'Faltaram');
    await enterMarking(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 1.3);
    await page.keyboard.press('Space');
    await expect(
      page.getByRole('alert').filter({ hasText: 'O áudio acabou e 3 frases ficaram sem marcar.' }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('alert')).toContainText('Continue da frase 2');
    await page.keyboard.press('z');
    await count(page, 0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('buraco no meio: continua da frase sem tempo, fecha o buraco e para', async ({ page }) => {
    await prepare(page, 'Buraco', [[0, 1200], [1200, 3600], null, [6000, 8300]]);
    await enterMarking(page, 'Continuar da frase 3');
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await expect.poll(() => audioSeconds(page)).toBeGreaterThanOrEqual(3.5);
    await waitAudio(page, 5.8);
    await page.keyboard.press('Space');
    await count(page, 4);
    await expect(page.getByRole('button', { name: 'Salvar marcações' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.paused)).toBe(
      true,
    );
    const times = await readTimings('Buraco');
    expect(times[2]).toEqual([null, null]);
  });

  test('desfazer depois de tudo marcado apaga a última e volta a pedir a frase', async ({ page }) => {
    await prepare(page, 'Depois do fim', [[0, 1200], [1200, 3600], [3600, 5700], null]);
    await enterMarking(page, 'Continuar da frase 4');
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await expect(page.getByText('Todas as frases marcadas.')).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('z');
    await count(page, 3);
    await expect(page.getByText('Todas as frases marcadas.')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continuar da frase 4' })).toBeVisible();
  });
});

test.describe('C-17: a rede cai marcando', () => {
  test('as marcas ficam e "Tentar de novo" volta ao início da frase atual', async ({ page, consoleGuard }) => {
    consoleGuard.allow(ALLOW);
    await prepare(page, 'Rede', [[0, 1200], [1200, 3600], null, null]);
    // Uma mudança ainda não salva: ela também tem de sobreviver.
    await page.getByRole('button', { name: /Dois\./ }).click();
    await page.getByRole('button', { name: 'Fim: mais 0,1 segundo' }).click();
    await page.route(
      (url) => url.origin !== new URL(page.url()).origin && url.pathname.includes('/audio/'),
      (route) => route.abort('connectionfailed'),
    );
    await enterMarking(page, 'Continuar da frase 3');
    await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível tocar o áudio.' })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('As marcações continuam aqui.');
    await count(page, 2);
    await expect(mainButton(page)).toHaveText('Tentar de novo');

    await page.unrouteAll();
    await mainButton(page).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect.poll(() => audioSeconds(page)).toBeGreaterThanOrEqual(3.5);
    expect(await audioSeconds(page)).toBeLessThan(4.5);
    await count(page, 2);
    await expect(page.getByRole('status').filter({ hasText: 'Mudanças não salvas' })).toBeVisible();
  });
});
