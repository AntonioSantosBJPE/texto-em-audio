import type { Page } from '@playwright/test';
import { audioFixture, longMp3, shortMp3, TRACK_AUDIO_ELEMENTS } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test, waitForHydration } from './support/fixtures';
import { createSecondUser, removeSecondUser, SECOND_USER } from './support/second-user';
import { createText } from './support/texts';

test.setTimeout(90_000);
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
type Saved = { userId: string; variantIds: string[]; index: number; positionMs: number };

const readStore = (page: Page) =>
  page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as Saved);
  }, STORE);

// Texto com um áudio; toca e pausa uma vez para o aparelho guardar quem é a variante. Devolve o texto e a variante.
async function textWithAudio(page: Page, title: string, file = audioFixture('exemplo-1.mp3', `${title}.mp3`)) {
  const textId = await createText(page, title);
  await page.goto(`/textos/${textId}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(file);
  await expect(card(page).getByRole('slider')).toBeVisible();
  await card(page).getByRole('button', { name: 'Tocar' }).click();
  await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
  await card(page).getByRole('button', { name: 'Pausar' }).click();
  await expect.poll(() => readStore(page)).not.toBeNull();
  const saved = (await readStore(page)) as Saved;
  return { textId, variantId: saved.variantIds[0] as string, userId: saved.userId };
}

// Áudios curtos (3 s): a fila prova a passagem de um para o outro, não o tempo que cada um leva.
async function threeTexts(page: Page) {
  const files = ['exemplo-1.mp3', 'exemplo-2.mp3', 'exemplo-3.mp3'];
  const made = [];
  for (const [index, file] of files.entries()) {
    // biome-ignore lint/performance/noAwaitInLoops: cada texto usa a mesma tela, em ordem
    made.push(await textWithAudio(page, `Fila ${index + 1}`, shortMp3(file, `fila-${index + 1}.mp3`, 3)));
  }
  return made;
}

// O motor da página que está aberta grava o próprio ponto ao sair (pagehide) e apagaria o que o teste escreveu. Por isso
// a escrita é a primeira coisa que a página seguinte faz, já depois da saída da anterior, uma vez só.
const writeStoreOnNextLoad = (page: Page, saved: Saved) =>
  page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('seeded') !== null) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key as string, value as string);
    },
    [STORE, JSON.stringify(saved)],
  );

test('C-12: a fila volta pausada no ponto guardado e toca até o fim', async ({ page }) => {
  await login(page);
  const [one, two, three] = await threeTexts(page);
  await writeStoreOnNextLoad(page, {
    userId: one?.userId ?? '',
    variantIds: [one, two, three].map((made) => made?.variantId ?? ''),
    index: 0,
    positionMs: 2000,
  });
  await page.goto('/textos');
  await expect(MINI(page)).toContainText('Fila · 1/3');
  await expect(MINI(page)).toContainText('Fila 1');
  await expect(MINI(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
  await MINI(page).getByRole('button', { name: 'Tocar' }).click();
  await expect(MINI(page)).toContainText('Fila · 2/3', { timeout: 20_000 });
  await expect(MINI(page)).toContainText('Fila 2');
  await expect(MINI(page)).toContainText('Fila · 3/3', { timeout: 20_000 });
  await expect(MINI(page)).toContainText('Fila 3');
  // No fim da fila ele para; não some nem toca de novo.
  await expect(MINI(page).getByRole('button', { name: 'Tocar' })).toBeVisible({ timeout: 20_000 });
});

test('C-12: um item apagado no meio da fila é pulado', async ({ page }) => {
  await login(page);
  const [one, two, three] = await threeTexts(page);
  await writeStoreOnNextLoad(page, {
    userId: one?.userId ?? '',
    variantIds: [one, two, three].map((made) => made?.variantId ?? ''),
    index: 0,
    positionMs: 2000,
  });
  await page.goto('/textos');
  await page.getByRole('button', { name: 'Ações do texto Fila 2' }).click();
  await page.getByRole('menuitem', { name: 'Apagar' }).click();
  await page.getByRole('button', { name: 'Apagar texto' }).click();
  await expect(page.getByText('Texto apagado')).toBeVisible();
  await MINI(page).getByRole('button', { name: 'Tocar' }).click();
  await expect(MINI(page)).toContainText('Fila 3', { timeout: 20_000 });
  await expect(MINI(page)).not.toContainText('Fila 2');
});

test.describe('C-13: o que apaga ou troca o áudio que toca', () => {
  test('trocar o áudio: toca até o servidor confirmar; falha no envio não para', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource|net::ERR/);
    await login(page);
    await textWithAudio(page, 'Trocar', longMp3('trocar.mp3'));
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();

    // Envio que falha: o áudio antigo segue.
    await page.route(
      (url) => url.pathname.includes('/audio/'),
      (route) => (route.request().method() === 'PUT' ? route.abort() : route.continue()),
    );
    await page.getByRole('button', { name: 'Trocar' }).click();
    await page.getByLabel('Arquivo de áudio').setInputFiles(audioFixture('exemplo-2.mp3', 'novo-falha.mp3'));
    await expect(page.getByRole('button', { name: 'Tentar de novo' }).first()).toBeVisible();
    await expect(MINI(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await page.unrouteAll();

    // Envio que termina: o antigo para e some do player.
    await page.getByRole('button', { name: 'Tentar de novo' }).first().click();
    await expect(card(page)).toBeVisible();
    await expect(MINI(page)).toHaveCount(0);
    await expect(card(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
  });

  test('apagar a variante e salvar: o áudio dela para; falha ao salvar não para', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource|net::ERR/);
    await page.addInitScript(TRACK_AUDIO_ELEMENTS);
    await login(page);
    const textId = await createText(page, 'Duas variantes');
    await page.goto(`/textos/${textId}/editar`);
    await page.getByRole('button', { name: 'Nova variante' }).click();
    await page.getByRole('textbox', { name: 'Nome da variante atual' }).fill('Primeira');
    await page.getByRole('textbox', { name: 'Nome da nova variante' }).fill('Segunda');
    await page.getByRole('button', { name: 'Criar variante' }).click();
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvo');
    await page.getByRole('button', { name: /^Áudio/ }).click();
    await page.getByRole('button', { name: /^Primeira/ }).click();
    await page.getByLabel('Arquivo de áudio').setInputFiles(longMp3('primeira.mp3'));
    await expect(card(page).getByRole('slider')).toBeVisible();
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();

    await page.getByRole('button', { name: /^Texto e frases/ }).click();
    await page.getByRole('button', { name: /^Primeira/ }).click();
    await page.getByRole('button', { name: 'Apagar', exact: true }).click();
    await page.getByRole('button', { name: 'Apagar variante' }).click();

    // O Salvar não chega ao servidor: nada foi apagado, e o áudio segue.
    await page.route('**/_serverFn/**', (route) => route.abort());
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Não foi possível salvar');
    await expect(MINI(page).or(card(page)).getByRole('button', { name: 'Pausar' }).first()).toBeVisible();
    await page.unrouteAll();

    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvo');
    await expect(MINI(page)).toHaveCount(0);
    // Sem mini-player e sem cartão: o estado vem dos próprios elementos de áudio.
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { __audios: HTMLAudioElement[] }).__audios.map((audio) => audio.paused),
        ),
      )
      .toEqual([true]);
  });

  test('apagar o texto: o áudio dele para', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource|net::ERR/);
    await page.addInitScript(TRACK_AUDIO_ELEMENTS);
    await login(page);
    await textWithAudio(page, 'Apagar tocando', longMp3('apagar.mp3'));
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Menu lateral' })
      .getByRole('link', { name: 'Textos', exact: true })
      .click();
    await expect(MINI(page)).toBeVisible();

    // Falha: o servidor não apaga e o áudio segue.
    await page.route('**/_serverFn/**', (route) => route.abort());
    await page.getByRole('button', { name: 'Ações do texto Apagar tocando' }).click();
    await page.getByRole('menuitem', { name: 'Apagar' }).click();
    await page.getByRole('button', { name: 'Apagar texto' }).click();
    await expect(page.getByRole('alertdialog').getByRole('alert')).toBeVisible();
    // O diálogo deixa o resto da página inerte: o estado vem do próprio elemento de áudio.
    expect(await page.evaluate(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.paused)).toBe(
      false,
    );
    await page.unrouteAll();
    await page.getByRole('button', { name: 'Apagar texto' }).click();
    await expect(page.getByText('Cadastre seu primeiro texto')).toBeVisible();
    await expect(MINI(page)).toHaveCount(0);
  });
});

test.describe('C-14: sair, sessão vencida e outra conta', () => {
  test('Sair para o áudio e apaga o que o aparelho guardou', async ({ page }) => {
    await page.addInitScript(TRACK_AUDIO_ELEMENTS);
    await login(page);
    await textWithAudio(page, 'Sair tocando', longMp3('sair.mp3'));
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    expect(await readStore(page)).not.toBeNull();
    await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Ajustes' }).click();
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.waitForURL(/\/login/);
    expect(await readStore(page)).toBeNull();
  });

  test('sessão vencida: o áudio para na navegação, e a mesma conta volta pausada no ponto', async ({
    page,
    context,
    consoleGuard,
  }) => {
    // A leitura da tela sai junto com a conferência da sessão: o navegador registra o 401 dela.
    consoleGuard.allow(/Failed to load resource: the server responded with a status of 401/);
    await page.addInitScript(TRACK_AUDIO_ELEMENTS);
    await login(page);
    await textWithAudio(page, 'Sessão vence', longMp3('vence.mp3'));
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await context.clearCookies();
    await page
      .getByRole('navigation', { name: 'Menu lateral' })
      .getByRole('link', { name: 'Textos', exact: true })
      .click();
    await page.waitForURL(/\/login/);
    const element = await page.evaluate(() => {
      const first = (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0];
      return { paused: first?.paused, src: first?.getAttribute('src') ?? '' };
    });
    expect(element.paused, 'o áudio parou').toBe(true);
    expect(element.src, 'a URL assinada foi solta').toBe('');
    const stored = await readStore(page);
    expect(stored, 'o ponto fica guardado').not.toBeNull();
    await login(page);
    await expect(MINI(page)).toContainText('Sessão vence');
    await expect(MINI(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
  });

  test('outra conta entra por outra aba: a aba que tocava para, solta o áudio e apaga o guardado', async ({
    page,
    context,
  }) => {
    await page.addInitScript(TRACK_AUDIO_ELEMENTS);
    await removeSecondUser();
    createSecondUser();
    try {
      await login(page);
      await textWithAudio(page, 'Título da primeira conta', longMp3('primeira-conta.mp3'));
      await card(page).getByRole('button', { name: 'Tocar' }).click();
      await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
      const menu = page.getByRole('navigation', { name: 'Menu lateral' });
      await menu.getByRole('link', { name: 'Textos', exact: true }).click();
      await expect(MINI(page)).toContainText('Título da primeira conta');
      // O vocabulário é a última leitura da tela e sai depois dela: ainda no ar sem os cookies, o 401 levaria ao login.
      await expect(page.getByRole('main')).toContainText('conhecidas');
      expect(await readStore(page)).not.toBeNull();

      // Outra aba do mesmo navegador: o cookie é um só, então entrar como a segunda conta troca a sessão desta aba também.
      await context.clearCookies();
      const other = await context.newPage();
      await other.goto('/login');
      await other.getByLabel('E-mail').fill(SECOND_USER.email);
      await other.getByLabel('Senha', { exact: true }).fill(SECOND_USER.password);
      await other.getByRole('button', { name: 'Entrar' }).click();
      await other.waitForURL((url) => !url.pathname.startsWith('/login'));

      // A primeira aba só percebe ao navegar, e então recarrega para a conta nova.
      await page.evaluate(() => {
        (window as unknown as { __before: boolean }).__before = true;
      });
      await menu.getByRole('link', { name: 'Ajustes' }).click();
      await page.waitForFunction(() => !(window as unknown as { __before?: boolean }).__before);
      await waitForHydration(page);
      await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
      await menu.getByRole('link', { name: 'Textos', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
      await expect(MINI(page)).toHaveCount(0);
      await expect(page.getByText('Título da primeira conta')).toHaveCount(0);
      const element = await page.evaluate(() => {
        const first = (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0];
        return { paused: first?.paused, src: first?.getAttribute('src') ?? '' };
      });
      expect(element.paused, 'o áudio parou').toBe(true);
      expect(element.src, 'a URL assinada foi solta').toBe('');
      expect(await readStore(page), 'o guardado da primeira conta foi apagado').toBeNull();
    } finally {
      await removeSecondUser();
    }
  });

  test('sessão vencida em outra aba e uma server function sem navegar: só o 401 do navegador, nenhum erro nosso', async ({
    page,
    context,
    consoleGuard,
  }) => {
    // O único registro aceito é o do próprio navegador para o 401; qualquer outro `console.error` (ex.: um `Response`
    // não tratado) reprova o teste pelo guarda de console.
    consoleGuard.allow(/Failed to load resource: the server responded with a status of 401/);
    await login(page);
    const { textId } = await textWithAudio(page, 'Sem sessão e sem navegar', longMp3('sem-navegar.mp3'));
    // O mini-player volta pedindo o endereço do áudio logo depois de a página hidratar; sem os cookies ainda no ar, ele
    // ficaria em "Carregando…".
    const restored = page.waitForResponse((response) => response.request().postData()?.includes('variantIds') === true);
    await page.goto(`/textos/${textId}/editar`);
    await restored;
    await page
      .getByRole('textbox', { name: /Título/ })
      .first()
      .fill('Outro título');
    await context.clearCookies();
    const refused = page.waitForResponse(
      (response) => response.url().includes('/_serverFn/') && response.status() === 401,
    );
    await page.getByRole('button', { name: 'Salvar' }).click();
    await refused;
    await expect(page.getByRole('status')).toHaveText('Não foi possível salvar');
    await expect(page).toHaveURL(new RegExp(`/textos/${textId}/editar`));
  });

  test('o que está guardado de outra conta não volta e é apagado', async ({ page }) => {
    await login(page);
    const { variantId } = await textWithAudio(page, 'Outra conta');
    await writeStoreOnNextLoad(page, {
      userId: 'outra-conta',
      variantIds: [variantId],
      index: 0,
      positionMs: 3000,
    });
    await page.goto('/textos');
    await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
    await expect(MINI(page)).toHaveCount(0);
    expect(await readStore(page)).toBeNull();
  });
});
