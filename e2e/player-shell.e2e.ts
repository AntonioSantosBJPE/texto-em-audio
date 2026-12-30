import type { Locator, Page } from '@playwright/test';
import { audioFixture, longMp3, TRACK_AUDIO_ELEMENTS } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { createText } from './support/texts';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const MINI = (page: Page) => page.getByRole('region', { name: 'Player' });
const card = (page: Page) => page.getByRole('group', { name: 'Áudio da variante' });

// Texto com áudio, aberto no passo 3 (por carga completa: o motor ainda não tem nada).
async function textWithAudio(page: Page, title: string, file = audioFixture('exemplo-1.mp3', 'mini-1.mp3')) {
  const id = await createText(page, title);
  await page.goto(`/textos/${id}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(file);
  await expect(card(page).getByRole('slider')).toBeVisible();
  return id;
}

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('sem caixa');
  return found;
}

test('C-11: navegar entre Textos, Ajustes e cadastro não interrompe o áudio, e o elemento é o mesmo', async ({
  page,
}) => {
  await page.addInitScript(TRACK_AUDIO_ELEMENTS);
  await login(page);
  await textWithAudio(page, 'Navegar', longMp3('mini-longo.mp3'));
  await card(page).getByRole('button', { name: 'Tocar' }).click();
  await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
  await expect(MINI(page)).toContainText(/0:0[1-9]/);
  const first = await page.evaluate(() => {
    const audios = (window as unknown as { __audios: HTMLAudioElement[] }).__audios;
    (window as unknown as { __first: HTMLAudioElement }).__first = audios[0] as HTMLAudioElement;
    return { count: audios.length, time: audios[0]?.currentTime ?? 0 };
  });
  expect(first.count).toBe(1);

  const sidebar = page.getByRole('navigation', { name: 'Menu lateral' });
  for (const target of ['Ajustes', 'Textos', 'Ouvir', 'Textos']) {
    // biome-ignore lint/performance/noAwaitInLoops: a navegação é em ordem, e o áudio segue tocando entre elas
    await sidebar.getByRole('link', { name: target, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(MINI(page)).toBeVisible();
  }
  await page.getByRole('link', { name: /Novo/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Novo texto' })).toBeVisible();
  await expect(MINI(page)).toContainText('Navegar');

  const after = await page.evaluate(() => {
    const w = window as unknown as { __audios: HTMLAudioElement[]; __first: HTMLAudioElement };
    return {
      count: w.__audios.length,
      same: w.__audios[0] === w.__first,
      paused: w.__first.paused,
      time: w.__first.currentTime,
    };
  });
  expect(after.count, 'um elemento de áudio só').toBe(1);
  expect(after.same).toBe(true);
  expect(after.paused, 'seguiu tocando').toBe(false);
  expect(after.time, 'o tempo seguiu').toBeGreaterThan(first.time);
});

test('o título do mini-player leva ao Detalhe do texto', async ({ page }) => {
  await login(page);
  const id = await textWithAudio(page, 'Título que leva');
  await card(page).getByRole('button', { name: 'Tocar' }).click();
  await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Ajustes' }).click();
  await MINI(page)
    .getByRole('link', { name: /Título que leva/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
});

test('C-16: fechar o mini-player por teclado leva o foco ao conteúdo, não ao body', async ({ page }) => {
  await login(page);
  await textWithAudio(page, 'Foco ao fechar');
  await card(page).getByRole('button', { name: 'Tocar' }).click();
  await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Ajustes' }).click();
  // Com a tela anterior ainda montada, o foco iria ao "Tocar" do cartão dela.
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
  await expect(MINI(page)).toBeVisible();
  await MINI(page).getByRole('button', { name: 'Fechar o player' }).focus();
  await page.keyboard.press('Enter');
  await expect(MINI(page)).toHaveCount(0);
  await expect(page.locator('main')).toBeFocused();
});

test.describe('celular (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const LONG = 'Um título muito, muito comprido, que não cabe numa linha só do mini-player no celular';

  test('C-17: mini-player, barra, Salvar, aviso e fim da lista não se cobrem; o título longo não quebra', async ({
    page,
  }) => {
    // Janela baixa: a lista passa da tela e o fim dela precisa de rolagem.
    await page.setViewportSize({ width: 390, height: 520 });
    await login(page);
    await createText(page, 'Outro texto');
    await textWithAudio(page, LONG);

    // O cartão do mesmo áudio está na tela: o mini-player não aparece.
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await expect(MINI(page)).toHaveCount(0);
    await card(page).getByRole('button', { name: 'Pausar' }).click();

    // Fora do cartão ele aparece, acima da barra inferior.
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
    await expect(MINI(page)).toBeVisible();
    const mini = await box(MINI(page));
    const nav = await box(page.getByRole('navigation', { name: 'Barra inferior' }));
    expect(mini.y + mini.height, 'acima da barra').toBeLessThanOrEqual(nav.y + 0.5);
    expect(mini.height, 'título longo não quebra a linha').toBeLessThan(80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const button of await MINI(page).getByRole('button').all()) {
      // biome-ignore lint/performance/noAwaitInLoops: poucas medidas, em sequência
      const size = await box(button);
      expect(size.width, 'alvo de toque').toBeGreaterThanOrEqual(44);
      expect(size.height, 'alvo de toque').toBeGreaterThanOrEqual(44);
    }

    // Fim da lista: o último cartão sobe acima do mini-player.
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(520);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const last = await box(page.getByRole('listitem').last());
    expect(last.y + last.height, 'o último cartão não fica atrás do mini-player').toBeLessThanOrEqual(mini.y);

    // O aviso sobe junto.
    await page.getByRole('button', { name: 'Ações do texto Outro texto' }).click();
    await page.getByRole('menuitem', { name: 'Arquivar' }).click();
    const notice = page.getByText('Texto arquivado');
    await expect(notice).toBeVisible();
    const noticeBox = await box(notice);
    expect(noticeBox.y + noticeBox.height, 'o aviso fica acima do mini-player').toBeLessThanOrEqual(mini.y);

    // Cadastro: o mini-player fica acima do Salvar, que continua inteiro.
    await page
      .getByRole('link', { name: new RegExp(LONG.slice(0, 20)) })
      .first()
      .click();
    await page.getByRole('link', { name: 'Editar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Editar texto' })).toBeVisible();
    await expect(MINI(page)).toBeVisible();
    const miniEdit = await box(MINI(page));
    const save = await box(page.getByRole('button', { name: 'Salvar' }));
    expect(miniEdit.y + miniEdit.height, 'acima do Salvar').toBeLessThanOrEqual(save.y);
    expect(save.y + save.height).toBeLessThanOrEqual(520);
    await expect(page.getByRole('navigation', { name: 'Barra inferior' })).toHaveCount(0);
  });

  test('durante o envio de um áudio novo, o atual segue e o mini-player aparece', async ({ page }) => {
    await login(page);
    await textWithAudio(page, 'Troca');
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await expect(MINI(page)).toHaveCount(0);
    // Segura o PUT: o cartão passa a mostrar o envio, e o player do cartão sai da tela.
    await page.route(
      (url) => url.pathname.includes('/audio/'),
      async (route) => {
        if (route.request().method() === 'PUT') return;
        await route.continue();
      },
    );
    await page.getByRole('button', { name: 'Trocar' }).click();
    await page.getByLabel('Arquivo de áudio').setInputFiles(audioFixture('exemplo-2.mp3', 'mini-2.mp3'));
    await expect(page.getByRole('group', { name: 'Envio do áudio' })).toBeVisible();
    await expect(MINI(page)).toBeVisible();
    await expect(MINI(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
  });
});

test('C-09: no computador, com título longo, o mini-player cabe no menu e os botões respondem', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);
  const title = 'Uma história muito longa sobre a padaria da esquina e os pães que saem do forno antes do sol nascer';
  await textWithAudio(page, title, longMp3('mini-titulo-longo.mp3'));
  await card(page).getByRole('button', { name: 'Tocar' }).click();
  await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Ajustes' }).click();

  const menu = await box(page.getByRole('navigation', { name: 'Menu lateral' }));
  const section = await box(MINI(page));
  expect(section.x + section.width).toBeLessThanOrEqual(menu.x + menu.width);
  const buttons = await MINI(page).getByRole('button').all();
  expect(buttons.length).toBeGreaterThan(2);
  for (const button of buttons) {
    // biome-ignore lint/performance/noAwaitInLoops: poucas medidas, em sequência
    const found = await box(button);
    expect(found.x).toBeGreaterThanOrEqual(section.x);
    expect(found.x + found.width).toBeLessThanOrEqual(section.x + section.width);
  }
  const heading = MINI(page).getByRole('link', { name: title });
  const name = heading.locator('b');
  expect(await name.evaluate((node) => node.scrollWidth > node.clientWidth), 'título cortado').toBe(true);
  await expect(name).toHaveCSS('text-overflow', 'ellipsis');
  await page.screenshot({ path: test.info().outputPath('mini-titulo-longo.png') });
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: `${process.env.CAPTURE_DIR}/mini-titulo-longo.png` });

  // Clique de verdade: o Playwright reprova se outra coisa estiver por cima.
  await MINI(page).getByRole('button', { name: 'Pausar' }).click();
  await expect(MINI(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
  await MINI(page).getByRole('button', { name: /^−5 s/ }).click();
  await MINI(page)
    .getByRole('button', { name: /^\+5 s/ })
    .click();
  await MINI(page).getByRole('button', { name: 'Fechar o player' }).click();
  await expect(MINI(page)).toHaveCount(0);
});
