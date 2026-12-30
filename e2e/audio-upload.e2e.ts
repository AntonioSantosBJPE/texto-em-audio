import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, Route } from '@playwright/test';
import { login } from './support/auth';
import { animationsSettled, axeViolations } from './support/axe';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { createText } from './support/texts';

const SEED = join(import.meta.dirname, '..', 'seed', 'audio');
// Nome próprio: a linha do seed ("exemplo-%") é conferida no storage por outro teste e não pode se misturar com estas.
const fixture = (file: string, name: string) => ({
  name,
  mimeType: 'audio/mpeg',
  buffer: readFileSync(join(SEED, file)),
});
const MP3 = fixture('exemplo-1.mp3', 'envio-1.mp3');
const MP3_2 = fixture('exemplo-2.mp3', 'envio-2.mp3');

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const picker = (page: Page) => page.getByLabel('Arquivo de áudio');
const readyCard = (page: Page) => page.getByRole('group', { name: 'Áudio da variante' });
const uploadCard = (page: Page) => page.getByRole('group', { name: 'Envio do áudio' });

async function openStep3(page: Page, title: string) {
  await login(page);
  const id = await createText(page, title);
  await page.goto(`/textos/${id}/editar?passo=3`);
  await expect(page.getByRole('button', { name: 'Escolher arquivo' })).toBeVisible();
  return id;
}

// Segura o PUT ao storage até `release()`; o resto do envio (início e confirmação) passa direto.
async function holdUploads(page: Page) {
  const held: Route[] = [];
  let open = false;
  await page.route(
    (url) => url.pathname.includes('/audio/'),
    async (route) => {
      if (route.request().method() === 'PUT' && !open) held.push(route);
      else await route.continue();
    },
  );
  return {
    count: () => held.length,
    release: async () => {
      open = true;
      await Promise.all(held.splice(0).map((route) => route.continue()));
    },
  };
}

test.describe('C-08: enviar, recarregar e ver o áudio', () => {
  test('o MP3 enviado fica salvo: nome, duração, tamanho e onda; a lista deixa de dizer "falta áudio"', async ({
    page,
  }) => {
    const id = await openStep3(page, 'Com áudio');
    await page.goto('/textos');
    const card = page.getByRole('listitem').filter({ hasText: 'Com áudio' });
    await expect(card).toContainText('Incompleto · falta áudio');

    await page.goto(`/textos/${id}/editar?passo=3`);
    await picker(page).setInputFiles(MP3);
    await expect(readyCard(page)).toContainText('envio-1.mp3');
    await expect(readyCard(page)).toContainText(/0:0[78] · 3\d KB/);

    await page.reload();
    await expect(readyCard(page)).toContainText('envio-1.mp3');
    await expect(readyCard(page)).toContainText(/0:0[78]/);
    const wave = await readyCard(page).locator('svg.block path').first().getAttribute('d');
    const heights = new Set([...(wave ?? '').matchAll(/v([\d.]+)h/g)].map((match) => match[1]));
    expect(heights.size, 'a onda varia (não é uma linha reta)').toBeGreaterThan(3);

    await page.goto('/textos');
    await expect(page.getByRole('listitem').filter({ hasText: 'Com áudio' })).not.toContainText('falta áudio');
    await expect(page.getByRole('listitem').filter({ hasText: 'Com áudio' })).toContainText('2 frases');
  });

  test('trocar o áudio mantém um só e mostra o novo depois de recarregar', async ({ page }) => {
    await openStep3(page, 'Troca');
    await picker(page).setInputFiles(MP3);
    await expect(readyCard(page)).toContainText('envio-1.mp3');
    await picker(page).setInputFiles(MP3_2);
    await expect(readyCard(page)).toContainText('envio-2.mp3');
    await page.reload();
    await expect(readyCard(page)).toContainText('envio-2.mp3');
    await expect(page.getByText('envio-1.mp3')).toHaveCount(0);
  });
});

test.describe('C-14: foco, teclado e anúncios no navegador', () => {
  test('o foco acompanha o envio por teclado e não se perde ao terminar ou cancelar', async ({ page }) => {
    await openStep3(page, 'Foco');
    const held = await holdUploads(page);
    const pick = page.getByRole('button', { name: 'Escolher arquivo' });
    await pick.focus();
    await expect(pick).toBeFocused();
    await picker(page).setInputFiles(MP3);
    const cancel = page.getByRole('button', { name: 'Cancelar' });
    await expect(cancel).toBeVisible();
    await expect(cancel).toBeFocused();
    await expect.poll(() => held.count()).toBe(1);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Escolher arquivo' })).toBeFocused();
    await held.release();

    await picker(page).setInputFiles(MP3);
    await expect(page.getByRole('button', { name: 'Cancelar' })).toBeVisible();
    await expect(readyCard(page)).toContainText('envio-1.mp3');
    await expect(page.getByRole('button', { name: 'Trocar' })).toBeFocused();
  });

  test('o progresso é anunciado em passos de 25%, não a cada 1%', async ({ page }) => {
    await openStep3(page, 'Anúncios');
    await page.evaluate(() => {
      const seen = new Set<string>();
      (window as unknown as { __seen: Set<string> }).__seen = seen;
      new MutationObserver(() => {
        for (const node of document.querySelectorAll('[role="status"].sr-only')) {
          // Regiões ainda vazias (a da marcação, montada quando o áudio fica pronto) não anunciam nada.
          if (node.textContent) seen.add(node.textContent);
        }
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await picker(page).setInputFiles(MP3);
    await expect(readyCard(page)).toContainText('envio-1.mp3');
    // Uma região viva que só muda de 25 em 25% tem no máximo 6 textos diferentes (Lendo, 0, 25, 50, 75, Conferindo).
    const seen = await page.evaluate(() => [...(window as unknown as { __seen: Set<string> }).__seen]);
    expect(seen.length, 'algum passo do progresso foi anunciado').toBeGreaterThan(0);
    expect(seen.length).toBeLessThanOrEqual(6);
    for (const text of seen) expect(text).toMatch(/^Enviando… (0|25|50|75|100)%$/);
  });
});

test.describe('C-11: sair com envio em andamento', () => {
  test('pergunta antes de sair; "Continuar enviando" mantém o envio e "Cancelar e sair" sai sem gravar', async ({
    page,
  }) => {
    const id = await openStep3(page, 'Sair');
    const held = await holdUploads(page);
    await picker(page).setInputFiles(MP3);
    await expect.poll(() => held.count()).toBe(1);
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    const dialog = page.getByRole('alertdialog', { name: 'Cancelar o envio?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Continuar enviando' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(uploadCard(page)).toBeVisible();

    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar e sair' }).click();
    await expect(page).toHaveURL(/\/textos$/);
    await held.release();
    await page.goto(`/textos/${id}/editar?passo=3`);
    await expect(page.getByRole('button', { name: 'Escolher arquivo' })).toBeVisible();
    await expect(readyCard(page)).toHaveCount(0);
  });
});

test.describe('C-15: CSP do build lê e envia MP3 e M4A', () => {
  test('MP3 no Chromium do Playwright', async ({ page }) => {
    await openStep3(page, 'CSP MP3');
    await picker(page).setInputFiles(MP3);
    await expect(readyCard(page)).toContainText('envio-1.mp3');
  });
});

// Os dois temas no mesmo estado da tela: o tema é a classe `dark` no <html>, como em `checkAxeAndScroll`.
async function expectAxeBothThemes(page: Page, label: string) {
  for (const theme of ['light', 'dark'] as const) {
    // biome-ignore lint/performance/noAwaitInLoops: um tema de cada vez na mesma página
    await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
    expect(await axeViolations(page), `${label} (${theme})`).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
}

test.describe('C-16: axe, toque e rolagem (claro e escuro)', () => {
  test('sem violações no passo 3, com e sem áudio, em 1280 e 390', async ({ page }) => {
    await openStep3(page, 'Axe');
    for (const size of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      // biome-ignore lint/performance/noAwaitInLoops: um tamanho de cada vez na mesma página
      await page.setViewportSize(size);
      await expectAxeBothThemes(page, `sem áudio ${size.width}`);
      if (size.width === 390) await expectTouchAndScroll(page);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await picker(page).setInputFiles(MP3);
    await expect(readyCard(page)).toContainText('envio-1.mp3');
    await expectAxeBothThemes(page, 'com áudio 1280');
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAxeBothThemes(page, 'com áudio 390');
    await expectTouchAndScroll(page);
  });

  test('sem violações durante o envio', async ({ page }) => {
    await openStep3(page, 'Axe envio');
    await page.setViewportSize({ width: 390, height: 844 });
    const held = await holdUploads(page);
    await picker(page).setInputFiles(MP3);
    await expect.poll(() => held.count()).toBe(1);
    await expect(uploadCard(page)).toBeVisible();
    await expectAxeBothThemes(page, 'durante o envio');
    await expectTouchAndScroll(page);
    await held.release();
  });
});

async function expectTouchAndScroll(page: Page) {
  await animationsSettled(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'rolagem horizontal').toBeLessThanOrEqual(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main button, main label, main a, footer button')]
      .filter((node) => node.offsetParent !== null && !node.closest('.sr-only'))
      .map((node) => ({ text: node.textContent?.trim().slice(0, 30) ?? '', h: node.getBoundingClientRect().height }))
      .filter((item) => item.h > 0 && item.h < 44),
  );
  expect(small, 'alvos de toque abaixo de 44 px').toEqual([]);
}
