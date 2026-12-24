import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import { countTexts, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { createText, EDIT_URL } from './support/texts';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const footerStatus = (page: Page) => page.locator('footer [role=status]');
const stepButton = (page: Page, n: 1 | 2) =>
  page.getByRole('button', { name: n === 1 ? /^Texto e frases/ : /^Traduções e notas/ });
const translation = (page: Page, n: number) => page.getByRole('textbox', { name: `Tradução da frase ${n}` });
const title = (page: Page) => page.getByRole('textbox', { name: 'Título' });
const STEP2_URL = /\/textos\/[0-9a-f-]{36}\/editar\?passo=2$/;

async function createLoggedIn(page: Page, name: string, body = 'One. Two.') {
  await login(page);
  await page.goto('/textos');
  return createText(page, name, { body });
}

test.describe('C-06: os dois passos são um documento só', () => {
  test('trocar de passo (barra, voltar, avançar) não salva nem pergunta; sair pergunta, inclusive pelo histórico', async ({
    page,
  }) => {
    await createLoggedIn(page, 'Documento único');
    await title(page).fill('Documento único II');
    await stepButton(page, 2).click();
    await expect(page).toHaveURL(STEP2_URL);
    await translation(page, 1).fill('Um.');

    await page.goBack();
    await expect(page).toHaveURL(EDIT_URL);
    await expect(title(page)).toHaveValue('Documento único II');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await page.goForward();
    await expect(page).toHaveURL(STEP2_URL);
    await expect(translation(page, 1)).toHaveValue('Um.');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(footerStatus(page)).toHaveText('Mudanças não salvas');

    // Sair do texto, com mudanças só no passo 2, pergunta.
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(page.getByRole('alertdialog', { name: 'Sair sem salvar?' })).toBeVisible();
    await page.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(page).toHaveURL(STEP2_URL);
    await expect(translation(page, 1)).toHaveValue('Um.');

    // Um só Salvar grava os dois passos.
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(footerStatus(page)).toHaveText('Salvo');
    await page.reload();
    await expect(translation(page, 1)).toHaveValue('Um.');
    await stepButton(page, 1).click();
    await expect(title(page)).toHaveValue('Documento único II');
  });

  test('"Próximo" em texto novo salva, abre o passo 2 e voltar leva ao passo 1 do texto salvo', async ({ page }) => {
    await login(page);
    await page.goto('/textos/novo');
    await expect(stepButton(page, 2)).toBeDisabled();
    await title(page).fill('Texto novo');
    await page.getByRole('textbox', { name: 'Texto completo' }).fill('One. Two.');
    await page.getByRole('button', { name: 'Dividir em frases' }).click();
    await page.getByRole('button', { name: /Próximo: traduções/ }).click();
    await expect(page).toHaveURL(STEP2_URL);
    await expect(page.getByRole('heading', { name: 'Texto novo', level: 1 })).toBeVisible();
    await expect(footerStatus(page)).toHaveText('Salvo');
    expect(await countTexts()).toBe(1);
    await page.goBack();
    await expect(page).toHaveURL(EDIT_URL);
    await expect(page.getByRole('heading', { name: 'Editar texto', level: 1 })).toBeVisible();
  });

  test('"Próximo" com texto não dividido fica no passo 1 e diz o porquê', async ({ page }) => {
    await login(page);
    await page.goto('/textos/novo');
    await title(page).fill('Sem dividir');
    await page.getByRole('textbox', { name: 'Texto completo' }).fill('One. Two.');
    await page.getByRole('button', { name: /Próximo: traduções/ }).click();
    await expect(page.getByText('Divida o texto em frases antes de salvar.')).toBeVisible();
    await expect(page).toHaveURL(/\/textos\/novo$/);
    expect(await countTexts()).toBe(0);
  });
});

test.describe('C-08: ?passo=2', () => {
  test('abre direto, recarrega no mesmo lugar e, com valor inválido, abre o passo 1', async ({ page }) => {
    const id = await createLoggedIn(page, 'Passo na URL');
    await page.goto(`/textos/${id}/editar?passo=2`);
    await expect(stepButton(page, 2)).toHaveAttribute('aria-current', 'step');
    await page.reload();
    await expect(stepButton(page, 2)).toHaveAttribute('aria-current', 'step');
    await expect(translation(page, 1)).toBeVisible();
    for (const invalid of ['1', '4', 'abc', '']) {
      // biome-ignore lint/performance/noAwaitInLoops: navegações em série na mesma página
      await page.goto(`/textos/${id}/editar?passo=${invalid}`);
      await expect(stepButton(page, 1)).toHaveAttribute('aria-current', 'step');
      await expect(title(page)).toBeVisible();
    }
  });

  test('o menu "⋯" da lista e dos arquivados leva ao passo 2; o cartão abre o Detalhe e "Editar" o passo 1', async ({
    page,
  }) => {
    await createLoggedIn(page, 'Menu das traduções');
    await page.goto('/textos');
    await page.getByRole('button', { name: 'Ações do texto Menu das traduções' }).click();
    await page.getByRole('menuitem', { name: 'Traduções e notas' }).click();
    await expect(page).toHaveURL(STEP2_URL);
    await expect(stepButton(page, 2)).toHaveAttribute('aria-current', 'step');

    await page.goto('/textos');
    await page.getByRole('link', { name: 'Menu das traduções' }).click();
    await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}$/);
    await page.getByRole('link', { name: 'Editar', exact: true }).click();
    await expect(page).toHaveURL(EDIT_URL);
    await expect(stepButton(page, 1)).toHaveAttribute('aria-current', 'step');

    await page.goto('/textos');
    await page.getByRole('button', { name: 'Ações do texto Menu das traduções' }).click();
    await page.getByRole('menuitem', { name: 'Arquivar' }).click();
    // O aviso só sai com a resposta: navegar antes corta o pedido ou abre os arquivados sem o texto.
    await expect(page.getByText('Texto arquivado')).toBeVisible();
    await page.goto('/textos/arquivados');
    await page.getByRole('button', { name: 'Ações do texto Menu das traduções' }).click();
    await page.getByRole('menuitem', { name: 'Traduções e notas' }).click();
    await expect(page).toHaveURL(STEP2_URL);
    await expect(stepButton(page, 2)).toHaveAttribute('aria-current', 'step');
  });
});

async function openSecondTab(page: Page, url: string): Promise<Page> {
  const other = await page.context().newPage();
  await other.goto(url);
  await expect(other.getByRole('textbox', { name: 'Título' }).or(translation(other, 1))).toBeVisible();
  return other;
}

test.describe('C-13: duas abas, uma em cada passo', () => {
  async function setup(page: Page) {
    const id = await createLoggedIn(page, 'Duas abas');
    await stepButton(page, 2).click();
    await expect(page).toHaveURL(STEP2_URL);
    const other = await openSecondTab(page, `/textos/${id}/editar`);
    await title(other).fill('Título da outra aba');
    await other.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(footerStatus(other)).toHaveText('Salvo');
    await translation(page, 1).fill('Minha tradução');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    return { id, other };
  }

  test('o conflito aparece no passo 2 e diz que "Salvar a minha" leva as traduções; "Carregar a versão salva" troca tudo', async ({
    page,
  }) => {
    const { other } = await setup(page);
    const banner = page.getByRole('alert').filter({ hasText: 'Este texto foi salvo em outra aba.' });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('inclusive traduções, notas e marcações');
    await expect(stepButton(page, 2)).toHaveAttribute('aria-current', 'step');
    await page.getByRole('button', { name: 'Carregar a versão salva' }).click();
    await expect(banner).toBeHidden();
    await expect(stepButton(page, 2)).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('heading', { name: 'Título da outra aba', level: 1 })).toBeVisible();
    await expect(translation(page, 1)).toHaveValue('');
    await other.close();
  });

  test('"Salvar a minha" grava título e traduções por cima da outra aba', async ({ page }) => {
    const { id, other } = await setup(page);
    await page.getByRole('button', { name: 'Salvar a minha' }).click();
    await expect(footerStatus(page)).toHaveText('Salvo');
    await page.goto(`/textos/${id}/editar?passo=2`);
    await expect(translation(page, 1)).toHaveValue('Minha tradução');
    await expect(page.getByRole('heading', { name: 'Duas abas', level: 1 })).toBeVisible();
    await other.close();
  });

  test('texto apagado em outra aba: o Salvar do passo 2 avisa e desliga', async ({ page }) => {
    const id = await createLoggedIn(page, 'Vai sumir');
    await stepButton(page, 2).click();
    const other = await openSecondTab(page, `/textos/${id}/editar`);
    await other.goto('/textos');
    await other.getByRole('button', { name: 'Ações do texto Vai sumir' }).click();
    await other.getByRole('menuitem', { name: 'Apagar' }).click();
    await other.getByRole('button', { name: 'Apagar texto' }).click();
    // Com o diálogo aberto o fundo sai da árvore de acessibilidade: o link já "some" para o getByRole com o delete ainda no ar.
    // O diálogo só fecha depois da resposta do servidor.
    await expect(other.getByRole('alertdialog')).toBeHidden();
    await expect(other.getByRole('link', { name: 'Vai sumir' })).toHaveCount(0);

    await translation(page, 1).fill('Ainda aqui');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Este texto foi apagado.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toBeDisabled();
    await expect(translation(page, 1)).toHaveValue('Ainda aqui');
    expect(await countTexts()).toBe(0);
    await other.close();
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`C-16: axe sem violações no passo 2, no aviso e no diálogo (${theme})`, async ({ page, context, baseURL }) => {
    await createLoggedIn(page, 'Acessível', 'One. Two.\nThree. Four.');
    await context.addCookies([{ name: 'theme', value: theme, url: baseURL ?? '' }]);
    await page.reload();
    await stepButton(page, 2).click();
    await expect(translation(page, 1)).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await page.getByRole('textbox', { name: 'Tradução completa' }).fill('Um. Dois.\nTrês. Quatro.');
    await page.getByRole('button', { name: 'Distribuir nas frases vazias' }).click();
    await expect(page.getByText('4 frases preenchidas. Revise antes de salvar.')).toBeVisible();
    await page.getByRole('button', { name: 'Adicionar nota' }).first().click();
    expect(await axeViolations(page)).toEqual([]);

    await translation(page, 1).fill('Um, revisado.');
    await page.getByRole('textbox', { name: 'Tradução completa' }).fill('Uma só. Linha. Aqui. Mesmo. Mais');
    await page.getByRole('button', { name: 'Desfazer' }).click();
    await page.getByRole('button', { name: 'Distribuir nas frases vazias' }).click();
    await expect(page.getByText('Nada foi preenchido.', { exact: false })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await stepButton(page, 1).click();
    await page.getByRole('button', { name: 'Editar texto completo' }).click();
    await page.getByRole('button', { name: 'Dividir de novo' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Dividir de novo?' })).toBeVisible();
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
  });
}

test('C-16: o axe espera as transições terminarem (Salvar passa de contorno a principal ao trocar de passo)', async ({
  page,
}) => {
  await createLoggedIn(page, 'Transição lenta');
  // Alonga a transição do botão só neste teste (folha adotada, que a CSP aceita): no meio dela o contraste é outro.
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('#text-save{transition-duration:2s !important}');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  await stepButton(page, 2).click();
  await expect(translation(page, 1)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test.describe('C-16: celular (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('passo 2: sem rolagem horizontal e com toque de 44 px (botões e campos de texto)', async ({ page }) => {
    await createLoggedIn(page, 'Texto no celular', 'One. Two.\nThree. Four.');
    await stepButton(page, 2).click();
    await expect(translation(page, 1)).toBeVisible();
    await page.getByRole('button', { name: 'Tradução completa' }).click();
    await page.getByRole('textbox', { name: 'Tradução completa' }).fill('Um. Dois.\nTrês. Quatro.');
    await page.getByRole('button', { name: 'Distribuir nas frases vazias' }).click();
    await expect(page.getByText('4 frases preenchidas. Revise antes de salvar.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await translation(page, 1).fill('');
    await page.getByRole('button', { name: 'Adicionar nota' }).first().click();
    const targets = {
      'Tradução vazia': translation(page, 1),
      'Tradução com texto': translation(page, 2),
      'Tradução completa (campo)': page.getByRole('textbox', { name: 'Tradução completa' }),
      Nota: page.getByRole('textbox', { name: 'Nota da frase 1' }),
      Salvar: page.getByRole('button', { name: 'Salvar', exact: true }),
      'Passo 1': stepButton(page, 1),
      'Passo 2': stepButton(page, 2),
      'Tradução completa': page.getByRole('button', { name: 'Tradução completa' }),
      Distribuir: page.getByRole('button', { name: 'Distribuir nas frases vazias' }),
      Desfazer: page.getByRole('button', { name: 'Desfazer' }),
      'Próxima sem tradução': page.getByRole('button', { name: 'Próxima sem tradução' }),
      'Adicionar nota': page.getByRole('button', { name: 'Adicionar nota' }).first(),
    };
    const heights = await Promise.all(
      Object.entries(targets).map(async ([name, target]) => [name, (await target.boundingBox())?.height ?? 0] as const),
    );
    expect(heights.filter(([, height]) => height < 44)).toEqual([]);
  });
});

test.describe('rodapé no celular', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('nos passos 1 e 2 o estado fica numa linha e os dois botões na de baixo (protótipo da 1.3)', async ({
    page,
  }) => {
    await createLoggedIn(page, 'Rodapé');
    const save = page.getByRole('button', { name: 'Salvar', exact: true });
    const centerY = async (target: ReturnType<Page['locator']>) => {
      const box = await target.boundingBox();
      return box === null ? Number.NaN : box.y + box.height / 2;
    };
    // Passo 1: o estado fica numa linha e os botões na de baixo.
    expect(await centerY(save)).toBeGreaterThan((await centerY(footerStatus(page))) + 20);
    await stepButton(page, 2).click();
    await expect(translation(page, 1)).toBeVisible();
    expect(await centerY(save)).toBeGreaterThan((await centerY(footerStatus(page))) + 20);
    const next = page.getByRole('button', { name: /Próximo: áudio/ });
    expect(Math.abs((await centerY(save)) - (await centerY(next)))).toBeLessThan(4);
  });
});

test('C-15: com 500 frases, a tecla chega à tela em menos de 100 ms (medido no build)', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const body = Array.from({ length: 500 }, (_, index) => `Frase número ${index + 1}.`).join(' ');
  const id = await createLoggedIn(page, 'Quinhentas', body);
  await page.goto(`/textos/${id}/editar?passo=2`);
  const field = translation(page, 250);
  await field.scrollIntoViewIfNeeded();
  await field.click();
  await page.evaluate(() => {
    const samples: number[] = [];
    (window as unknown as { __latency: number[] }).__latency = samples;
    let start = 0;
    document.addEventListener('keydown', (event) => (start = event.timeStamp), true);
    document.addEventListener(
      'input',
      () => {
        // Duas quadros depois: a tecla já foi pintada.
        requestAnimationFrame(() => requestAnimationFrame(() => samples.push(performance.now() - start)));
      },
      true,
    );
  });
  const typed = 'traducao de teste com varias letras digitadas';
  await page.keyboard.type(typed, { delay: 80 });
  // Cada tecla registra a amostra dois quadros depois: espera a última, não um tempo.
  await page.waitForFunction(
    (count) => (window as unknown as { __latency: number[] }).__latency.length >= count,
    typed.length,
  );
  const samples = await page.evaluate(() => (window as unknown as { __latency: number[] }).__latency);
  expect(samples.length).toBeGreaterThanOrEqual(40);
  const sorted = [...samples].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const worst = sorted.at(-1) ?? 0;
  testInfo.annotations.push({
    type: 'latência',
    description: `mediana ${median.toFixed(1)} ms, pior ${worst.toFixed(1)} ms`,
  });
  // biome-ignore lint/suspicious/noConsole: a medição vai para o tasks.md
  console.log(
    `latência (500 frases): mediana ${median.toFixed(1)} ms, pior ${worst.toFixed(1)} ms, ${samples.length} teclas`,
  );
  expect(worst).toBeLessThan(100);
});

test.describe('abrir pela lista com a resposta do servidor atrasada', () => {
  // Segura as chamadas ao servidor até `release()`.
  async function hold(page: Page) {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/_serverFn/**', async (route) => {
      await gate;
      await route.continue();
    });
    return release;
  }

  test('nada aparece antes do loader; o digitado depois fica e o Voltar do navegador pergunta antes de sair', async ({
    page,
  }) => {
    // O texto fica no cache do navegador: a lista é aberta por navegação interna, sem recarregar.
    await createLoggedIn(page, 'Abertura');
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(page.getByRole('link', { name: 'Abertura' })).toBeVisible();

    const release = await hold(page);
    await page.getByRole('link', { name: 'Abertura' }).click();
    // Com a resposta pendente a tela não abre (nem com o texto do cache, nem como "novo"),.
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveCount(0);
    release();
    await page.getByRole('link', { name: 'Editar', exact: true }).click();
    await expect(title(page)).toHaveValue('Abertura');
    await title(page).fill('Abertura digitada');
    await page.waitForLoadState('networkidle');
    await expect(title(page)).toHaveValue('Abertura digitada');
    await expect(footerStatus(page)).toHaveText('Mudanças não salvas');

    // Voltar do navegador com mudanças pergunta; "Continuar editando" mantém a URL e o texto.
    await page.goBack();
    const dialog = page.getByRole('alertdialog', { name: 'Sair sem salvar?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(page).toHaveURL(EDIT_URL);
    await expect(title(page)).toHaveValue('Abertura digitada');

    // Depois de trocar de passo: o Voltar entre passos não pergunta; o Voltar seguinte (sair) pergunta.
    await stepButton(page, 2).click();
    await expect(page).toHaveURL(STEP2_URL);
    await page.goBack();
    await expect(page).toHaveURL(EDIT_URL);
    await expect(dialog).toBeHidden();
    await page.goBack();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(page).toHaveURL(EDIT_URL);
    await expect(title(page)).toHaveValue('Abertura digitada');
  });
});

test.describe('foco quando o botão se desliga (Chromium de verdade, por teclado)', () => {
  const saveButton = (page: Page) => page.getByRole('button', { name: 'Salvar', exact: true });

  test('Distribuir que preenche tudo leva o foco a "Desfazer"; Desfazer o devolve a "Distribuir"', async ({ page }) => {
    await createLoggedIn(page, 'Foco distribuir', 'One. Two.');
    await stepButton(page, 2).click();
    await page.getByRole('textbox', { name: 'Tradução completa' }).fill('Um. Dois.');
    const distribute = page.getByRole('button', { name: 'Distribuir nas frases vazias' });
    await distribute.focus();
    await page.keyboard.press('Enter');
    await expect(distribute).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Desfazer' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(distribute).toBeEnabled();
    await expect(distribute).toBeFocused();
  });

  for (const step of [1, 2] as const) {
    test(`Salvar no passo ${step}: o foco continua no botão, com sucesso e com falha`, async ({
      page,
      consoleGuard,
    }) => {
      consoleGuard.allow(/Failed to load resource|net::ERR/);
      await createLoggedIn(page, `Foco salvar ${step}`);
      if (step === 2) await stepButton(page, 2).click();
      const edit = async (value: string) => {
        if (step === 1) await title(page).fill(value);
        else await translation(page, 1).fill(value);
        await saveButton(page).focus();
      };
      await edit('um');
      await page.keyboard.press('Enter');
      await expect(footerStatus(page)).toHaveText('Salvo');
      await expect(saveButton(page)).toBeFocused();

      await edit('dois');
      await page.route('**/_serverFn/**', (route) => route.abort());
      await page.keyboard.press('Enter');
      await expect(footerStatus(page)).toHaveText('Não foi possível salvar');
      await expect(saveButton(page)).toBeFocused();
      await page.unroute('**/_serverFn/**');
    });
  }

  test('quem moveu o foco durante o envio não é puxado de volta, e o clique duplo gera um envio só', async ({
    page,
  }) => {
    await createLoggedIn(page, 'Foco movido');
    await title(page).fill('Foco movido 2');
    let calls = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/_serverFn/**', async (route) => {
      // Só os salvamentos (POST): depois do Salvar, a consulta de áudios do texto é refeita (GET).
      if (route.request().method() === 'POST') calls += 1;
      await gate;
      await route.continue();
    });
    const save = page.getByRole('button', { name: 'Salvar', exact: true });
    await save.dblclick();
    await expect(footerStatus(page)).toHaveText('Salvando…');
    await page.getByRole('textbox', { name: 'Fonte' }).focus();
    release();
    await expect(footerStatus(page)).toHaveText('Salvo');
    await expect(page.getByRole('textbox', { name: 'Fonte' })).toBeFocused();
    expect(calls).toBe(1);
  });

  test('"Próximo: traduções" que falha mantém o foco nele', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource|net::ERR/);
    await createLoggedIn(page, 'Foco próximo');
    await title(page).fill('Foco próximo 2');
    const next = page.getByRole('button', { name: /Próximo: traduções/ });
    await next.focus();
    await page.route('**/_serverFn/**', (route) => route.abort());
    await page.keyboard.press('Enter');
    await expect(footerStatus(page)).toHaveText('Não foi possível salvar');
    await expect(next).toBeFocused();
    await page.unroute('**/_serverFn/**');
  });
});

for (const size of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`rodapé no pé da janela com pouco conteúdo (${size.width} px)`, () => {
    test.use({ viewport: size });

    test('passos 1 e 2: o rodapé encosta no fim da janela e não cria rolagem', async ({ page }) => {
      await createLoggedIn(page, 'Pouco conteúdo', 'One.');
      const check = async () => {
        const box = await page.locator('footer:has([role=status])').boundingBox();
        expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(size.height);
        expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
      };
      await stepButton(page, 2).click();
      await expect(translation(page, 1)).toBeVisible();
      await check();
      // O passo 1 é mais alto que a janela no celular (aí a rolagem é do conteúdo): confere só o fim da página.
      await stepButton(page, 1).click();
      await expect(title(page)).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const box = await page.locator('footer:has([role=status])').boundingBox();
      expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(size.height);
    });
  });
}
