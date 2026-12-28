import type { Page } from '@playwright/test';
import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { addListens, readListens, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { makePlayables, panel, queueItem, queueTitles } from './support/playlist';

test.setTimeout(90_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const EMPTY = 'Nenhum texto nessa seleção. Escolha uma fase, tag ou textos acima.';
const search = (page: Page) => new URL(page.url()).search;
const chip = (page: Page, name: string | RegExp) => page.getByRole('button', { name, pressed: true });

async function seed(page: Page) {
  await login(page);
  await makePlayables(
    page,
    [
      { title: 'Url A', phase: 'done', tag: 'viagem' },
      { title: 'Url B', phase: 'mastering', tag: 'casa' },
      { title: 'Url C', phase: 'practicing', tag: 'viagem' },
    ],
    longMp3('url.mp3', 4),
  );
}

test.describe('C-04: o critério vive na URL', () => {
  test('padrão: Dominando e Concluídos; a URL limpa não mostra o padrão', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir');
    await expect(queueTitles(page)).toHaveCount(2);
    await expect(chip(page, /^Dominando/)).toBeVisible();
    await expect(chip(page, /^Concluídos/)).toBeVisible();
    expect(search(page)).toBe('');
  });

  test('"fases=" vazio (nenhuma fase) sobrevive ao roteador e ao recarregar', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir?fases=');
    await expect(page.getByText(EMPTY)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tocar fila' })).toBeDisabled();
    expect(search(page)).toBe('?fases=');
    await page.reload();
    await expect(page.getByText(EMPTY)).toBeVisible();
    expect(search(page)).toBe('?fases=');
    expect(
      await page
        .getByRole('button', { pressed: true })
        .filter({ hasText: /Dominando|Concluídos/ })
        .count(),
    ).toBe(0);
  });

  test('desmarcar as duas fases do padrão grava "fases=" e recarregar mantém a seleção vazia', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir');
    await chip(page, /^Dominando/).click();
    await chip(page, /^Concluídos/).click();
    await expect(page.getByText(EMPTY)).toBeVisible();
    await expect.poll(() => search(page)).toBe('?fases=');
    await page.reload();
    await expect(page.getByText(EMPTY)).toBeVisible();
  });

  test('abrir o link refaz a montagem (tags, embaralhar e repetir) e recarregar a mantém', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir?modo=tags&tags=viagem&embaralhar=nao&repetir=sim');
    await expect(chip(page, /viagem/)).toBeVisible();
    await expect(queueTitles(page)).toHaveText(['Url A', 'Url C']);
    await expect(page.getByRole('button', { name: 'Embaralhar', pressed: false }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Repetir a fila', pressed: true }).first()).toBeVisible();
    await page.reload();
    await expect(queueTitles(page)).toHaveText(['Url A', 'Url C']);
    expect(search(page)).toContain('modo=tags');
  });

  test('mudar o critério pela tela escreve na URL; modo "Escolher textos" guarda os números', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir');
    await page.getByRole('button', { name: 'Por tags' }).click();
    await page.getByRole('button', { name: /^# viagem/ }).click();
    await expect(queueTitles(page)).toHaveText(['Url A', 'Url C']);
    expect(search(page)).toContain('tags=viagem');
    await page.getByRole('button', { name: 'Escolher textos' }).click();
    await page.getByRole('checkbox').nth(1).click();
    await expect(queueTitles(page)).toHaveCount(1);
    // Um texto só vai à URL sem aspas, como as outras listas.
    await expect.poll(() => search(page)).toMatch(/textos=\d+(&|$)/);
    await page.reload();
    await expect(queueTitles(page)).toHaveCount(1);
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1);
  });

  test('um valor inválido na URL é ignorado, sem erro', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir?modo=xyz&fases=nada,concluido&embaralhar=talvez&repetir=quem');
    await expect(page.getByRole('heading', { level: 1, name: 'Ouvir' })).toBeVisible();
    await expect(queueTitles(page)).toHaveText(['Url A']);
    await expect(page.getByRole('button', { name: 'Embaralhar', pressed: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Repetir a fila', pressed: false }).first()).toBeVisible();
  });
});

test.describe('C-04: a fila que toca volta depois de recarregar', () => {
  test('mesma faixa e posição, pausada, e a lista reconhece a fila', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir?embaralhar=nao');
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect(panel(page).getByText('Tocando · 1 de 2')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Próximo texto' }).click();
    await expect(panel(page).getByText('Tocando · 2 de 2')).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    // Deixa o áudio andar um pouco e pausa: o aparelho guarda esse ponto.
    await expect
      .poll(
        async () =>
          (await panel(page)
            .locator('span', { hasText: /^0:0[1-9]$/ })
            .count()) > 0,
        { timeout: 10_000 },
      )
      .toBe(true);
    await panel(page).getByRole('button', { name: 'Pausar' }).click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tea.player.v1') ?? 'null'));
    expect(saved.positionMs).toBeGreaterThanOrEqual(1000);
    await page.reload();
    await expect(panel(page).getByText('Tocando · 2 de 2')).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
    await expect(queueItem(page, 'Url B')).toHaveAttribute('aria-current', 'true');
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('tea.player.v1') ?? 'null'));
    expect(after.playlist.origin).toBe(saved.playlist.origin);
    expect(after.index).toBe(1);
    expect(after.positionMs).toBeGreaterThanOrEqual(saved.positionMs - 500);
  });
});

test.describe('há mais tempo sem ouvir', () => {
  test('ordena pela última escuta, desliga Embaralhar e sobrevive ao recarregar', async ({ page }) => {
    await login(page);
    await makePlayables(page, [
      { title: 'Ouvido agora', phase: 'done' },
      { title: 'Nunca A', phase: 'done' },
      { title: 'Ouvido antes', phase: 'done' },
    ]);
    await addListens('Ouvido agora', 1, 0);
    await addListens('Ouvido antes', 1, 3 * 24 * 60);
    await page.goto('/ouvir');
    await page.getByRole('button', { name: /^Há mais tempo sem ouvir/ }).click();

    const expected = ['Nunca A', 'Ouvido antes', 'Ouvido agora'];
    await expect(queueTitles(page)).toHaveText(expected);
    await expect.poll(() => search(page)).toContain('ordem=antigos');
    expect(search(page)).toContain('embaralhar=nao');
    await expect(queueItem(page, 'Nunca A').getByText('nunca ouvido')).toBeVisible();
    await expect(queueItem(page, 'Ouvido antes').getByText('ouvido há 3 dias')).toBeVisible();
    await expect(queueItem(page, 'Ouvido agora').getByText('ouvido hoje')).toBeVisible();
    await expect(page.getByText('há mais tempo primeiro')).toBeVisible();

    await page.reload();
    await expect(queueTitles(page)).toHaveText(expected);
    await expect(page.getByRole('button', { name: 'Embaralhar', pressed: false }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Embaralhar' }).first().click();
    await expect.poll(() => search(page)).not.toContain('ordem=');
    await expect(page.getByText('nunca ouvido')).toHaveCount(0);
  });
});

async function playOldest(page: Page, audio?: ReturnType<typeof longMp3>) {
  await login(page);
  await makePlayables(
    page,
    [
      { title: 'Ouvido agora', phase: 'done' },
      { title: 'Nunca A', phase: 'done' },
      { title: 'Ouvido antes', phase: 'done' },
    ],
    audio,
  );
  await addListens('Ouvido agora', 1, 0);
  await addListens('Ouvido antes', 1, 3 * 24 * 60);
  await page.goto('/ouvir');
  await page.getByRole('button', { name: /^Há mais tempo sem ouvir/ }).click();
  await expect(queueTitles(page)).toHaveText(['Nunca A', 'Ouvido antes', 'Ouvido agora']);
  await page.getByRole('button', { name: 'Tocar fila' }).click();
  await expect(panel(page).getByText('Tocando · 1 de 3')).toBeVisible();
}

test.describe('há mais tempo sem ouvir, com a fila tocando', () => {
  test('a escuta que termina no meio atualiza a linha e não reordena a fila', async ({ page }) => {
    await playOldest(page);
    await expect.poll(async () => (await readListens()).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
    // A linha já diz "hoje": a lista foi relida com a escuta nova, que a poria no fim.
    await expect(queueItem(page, 'Nunca A').getByText('ouvido hoje')).toBeVisible();
    await expect(queueTitles(page)).toHaveText(['Nunca A', 'Ouvido antes', 'Ouvido agora']);
    await expect(panel(page).getByText(/· [23] de 3/)).toBeVisible();
  });

  test('ligar Embaralhar tira a ordem da URL e a fila segue tocando', async ({ page }) => {
    await playOldest(page, longMp3('antigos.mp3', 40));
    const shuffle = page.getByRole('button', { name: 'Embaralhar' }).first();
    await expect(shuffle).toHaveAttribute('aria-pressed', 'false');
    await shuffle.click();
    await expect(shuffle).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => search(page)).not.toContain('ordem=');
    expect(search(page)).not.toContain('embaralhar=nao');
    await expect(panel(page).getByText('Tocando · 1 de 3')).toBeVisible();
    await expect(queueTitles(page).first()).toHaveText('Nunca A');
    await expect(queueTitles(page)).toHaveCount(3);
    await expect(page.getByText('há mais tempo primeiro')).toHaveCount(0);
    await expect(page.getByText(/· embaralhado/)).toBeVisible();
    // Desligar de novo: a ordem do número nas seguintes, ainda a mesma fila.
    await shuffle.click();
    await expect(shuffle).toHaveAttribute('aria-pressed', 'false');
    await expect(panel(page).getByText('Tocando · 1 de 3')).toBeVisible();
    await expect(queueTitles(page)).toHaveText(['Nunca A', 'Ouvido agora', 'Ouvido antes']);
  });
});
