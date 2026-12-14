import type { Page } from '@playwright/test';
import { audioFixture } from './support/audio-files';
import { readVariantTimings, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { MP3, mainButton, markFirst, prepare, savedCount, waitAudio } from './support/marking';
import { createText } from './support/texts';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const STORE = 'tea.player.v1';
const MINI = (page: Page) => page.getByRole('region', { name: 'Player' });
const card = (page: Page) => page.getByRole('group', { name: 'Áudio da variante' });
const readStore = (page: Page) => page.evaluate((key) => localStorage.getItem(key), STORE);

async function saveAndWait(page: Page) {
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();
}

test.describe('duas variantes', () => {
  test('marcar a segunda não mexe na primeira; recarregar no modo abre a primeira', async ({ page }) => {
    await prepare(page, 'Duas variantes');
    // A variante única ganha nome e uma segunda, com cópia das frases; salvo, volta ao passo 3.
    await page.goto(page.url().replace('?passo=3', ''));
    await page.getByRole('button', { name: 'Nova variante' }).click();
    await page.getByRole('textbox', { name: 'Nome da variante atual' }).fill('Longa');
    await page.getByRole('textbox', { name: 'Nome da nova variante' }).fill('Curta');
    await page.getByRole('checkbox', { name: /cópia das frases/ }).check();
    await page.getByRole('button', { name: 'Criar variante' }).click();
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();
    await page.goto(`${page.url().split('?')[0]}?passo=3`);

    // Áudio da segunda.
    await page.getByRole('button', { name: /^Curta/ }).click();
    await page.getByLabel('Arquivo de áudio').setInputFiles(MP3);
    await expect(card(page)).toContainText('marcacao-1.mp3');

    // Marca a primeira (uma frase) e salva. Contagens pequenas e diferentes: o que se prova é qual variante recebe as marcas.
    await page.getByRole('button', { name: /^Longa/ }).click();
    await markFirst(page, 1);
    await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();
    await saveAndWait(page);
    const first = await readVariantTimings('Duas variantes');
    expect(first.Longa?.filter(([start]) => start !== null)).toHaveLength(1);
    expect(first.Curta?.every(([start, end]) => start === null && end === null)).toBe(true);

    // Marca a segunda (duas frases) e salva: a primeira fica igual.
    await page.getByRole('button', { name: /^Curta/ }).click();
    await markFirst(page, 2);
    await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();
    await saveAndWait(page);
    const both = await readVariantTimings('Duas variantes');
    expect(both.Longa).toEqual(first.Longa);
    expect(both.Curta?.filter(([start]) => start !== null)).toHaveLength(2);

    // Recarregar com o modo pedido: abre a primeira variante (a URL pedida não traz `variante`), com as marcas dela.
    await page.goto(`${page.url().split('?')[0]}?passo=3&modo=marcar`);
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toBeVisible();
    await expect(mainButton(page)).toContainText('Continuar da frase 2');
    await savedCount(page, 1);
  });
});

test.describe('mini-player com outro texto tocando', () => {
  test('marcar para o outro, não mexe no ponto guardado dele e, ao sair, o novo fica pausado no começo', async ({
    page,
  }) => {
    await prepare(page, 'Outro texto');
    // O aparelho guarda o ponto do outro texto: toca e pausa uma vez, depois toca de novo.
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await waitAudio(page, 0.5);
    await card(page).getByRole('button', { name: 'Pausar' }).click();
    await expect.poll(() => readStore(page)).not.toBeNull();
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await waitAudio(page, 1);

    // Outro texto, criado em outra aba para não parar este player; depois abre-se pela lista, sem recarregar a página.
    const other = await page.context().newPage();
    const secondId = await createText(other, 'Texto marcado', { body: 'Um. Dois. Três. Quatro.' });
    await other.goto(`/textos/${secondId}/editar?passo=3`);
    await other.getByLabel('Arquivo de áudio').setInputFiles(audioFixture('exemplo-2.mp3', 'segundo.mp3'));
    await expect(card(other)).toContainText('segundo.mp3');
    await other.close();

    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(MINI(page)).toContainText('Outro texto');
    await page.getByRole('button', { name: 'Ações do texto Texto marcado' }).click();
    await page.getByRole('menuitem', { name: 'Áudio e marcação' }).click();
    // Ainda tocando o outro, vindo de dentro do app.
    await expect(MINI(page)).toBeVisible();
    const before = await readStore(page);
    expect(before).not.toBeNull();

    await page.getByRole('button', { name: 'Marcar frases' }).click();
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toBeVisible();
    await expect(MINI(page)).toHaveCount(0);
    // O outro parou: o único áudio da página não toca.
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios.every((a) => a.paused)),
      )
      .toBe(true);
    // Marcar e ouvir um trecho não mexem no ponto guardado.
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 1.3);
    expect(await readStore(page)).toBe(before);

    // Sai: o novo fica pausado no começo e só então é guardado.
    await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();
    await expect(MINI(page)).toContainText('Texto marcado');
    await expect(MINI(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
    const after = JSON.parse((await readStore(page)) ?? 'null') as { variantIds: string[]; positionMs: number };
    expect(after.variantIds).toHaveLength(1);
    expect(after.positionMs).toBe(0);
    expect(await readStore(page)).not.toBe(before);
  });
});
