import type { Page, Request } from '@playwright/test';
import { TRANSLATION_MAX } from '../src/domain/texts';
import { login } from './support/auth';
import { countArchived, countTexts, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { isSamePage, markPage, menu, openFromMenu } from './support/session';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

async function openNew(page: Page) {
  await login(page);
  await page.goto('/textos/novo');
  await expect(page.getByRole('heading', { name: 'Novo texto', level: 1 })).toBeVisible();
}

test('o primeiro Salvar troca a URL para a de edição sem remontar a tela: foco, rolagem e digitação seguem', async ({
  page,
}) => {
  await openNew(page);
  await page.getByRole('textbox', { name: 'Título' }).fill('Meu primeiro texto');
  const notes = page.getByRole('textbox', { name: 'Notas do texto' });
  await notes.fill('uma nota');
  // Marca o nó: se a tela remontasse, a marca sumiria.
  await page.evaluate(() => {
    (document.getElementById('text-notes') as HTMLElement & { __mark?: boolean }).__mark = true;
  });

  // Segura a resposta para digitar durante o envio.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_serverFn/**', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await held;
    return route.continue();
  });
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status')).toHaveText('Salvando…');
  await notes.click();
  await page.keyboard.type(' e mais');
  release();

  await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}\/editar$/);
  await expect(page.getByRole('heading', { name: 'Editar texto', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => (document.getElementById('text-notes') as { __mark?: boolean }).__mark)).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('text-notes');
  await expect(notes).toHaveValue('uma nota e mais');
  await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
  expect(await countTexts()).toBe(1);

  // Recarregar na URL de edição mostra o que foi salvo.
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Meu primeiro texto');
  await expect(page.getByRole('textbox', { name: 'Notas do texto' })).toHaveValue('uma nota');
});

const EDIT_URL = /\/textos\/([0-9a-f-]{36})\/editar$/;

// Cria um texto com título e devolve o ID (já na URL de edição).
async function createText(page: Page, title: string, options: { loggedIn?: boolean } = {}): Promise<string> {
  if (options.loggedIn === true) await page.goto('/textos/novo');
  else await openNew(page);
  await page.getByRole('textbox', { name: 'Título' }).fill(title);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await expect(page.getByRole('status')).toHaveText('Salvo');
  return EDIT_URL.exec(page.url())?.[1] ?? '';
}

// A segunda aba não passa pelo fixture: espera a hidratação à mão.
async function openSecondTab(page: Page, id: string): Promise<Page> {
  const other = await page.context().newPage();
  await other.goto(`/textos/${id}/editar`);
  await other.waitForFunction(() =>
    [...document.body.querySelectorAll('*')].some((node) =>
      Object.keys(node).some((k) => k.startsWith('__reactFiber')),
    ),
  );
  await expect(other.getByRole('textbox', { name: 'Título' })).toBeVisible();
  return other;
}

async function saveInOtherTab(other: Page, title: string) {
  await other.getByRole('textbox', { name: 'Título' }).fill(title);
  await other.getByRole('button', { name: 'Salvar' }).click();
  await expect(other.getByRole('status')).toHaveText('Salvo');
}

test.describe('C-17: duas abas', () => {
  test('a segunda a salvar vê o aviso; "Carregar a versão salva" mostra a da outra aba', async ({ page }) => {
    const id = await createText(page, 'Texto original');
    const other = await openSecondTab(page, id);
    await saveInOtherTab(other, 'Título da outra aba');

    await page.getByRole('textbox', { name: 'Título' }).fill('Título da primeira aba');
    await page.getByRole('button', { name: 'Salvar' }).click();
    const banner = page.getByRole('alert').filter({ hasText: 'Este texto foi salvo em outra aba.' });
    await expect(banner).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Título da primeira aba');

    await page.getByRole('button', { name: 'Carregar a versão salva' }).click();
    await expect(banner).toBeHidden();
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Título da outra aba');
    await expect(page.getByRole('status')).toHaveText('Salvo');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('text-title');
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Título da outra aba');
    await other.close();
  });

  test('"Salvar a minha" substitui a versão da outra aba', async ({ page }) => {
    const id = await createText(page, 'Texto original');
    const other = await openSecondTab(page, id);
    await saveInOtherTab(other, 'Título da outra aba');

    await page.getByRole('textbox', { name: 'Título' }).fill('Título da primeira aba');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await page.getByRole('button', { name: 'Salvar a minha' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvo');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await countTexts()).toBe(1);
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Título da primeira aba');
    await other.close();
  });

  test('corrida: a outra aba grava enquanto o meu envio está parado na rede; o meu vira aviso, não sobrescreve', async ({
    page,
  }) => {
    const id = await createText(page, 'Texto original');
    const other = await openSecondTab(page, id);

    // Segura só o meu envio; a outra aba salva inteira nesse intervalo.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/_serverFn/**', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await held;
      return route.continue();
    });
    await page.getByRole('textbox', { name: 'Título' }).fill('Título da primeira aba');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvando…');

    await saveInOtherTab(other, 'Título da outra aba');
    // A outra já gravou; só agora o meu envio chega ao servidor.
    release();
    await expect(page.getByRole('alert').filter({ hasText: 'Este texto foi salvo em outra aba.' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
    await page.unroute('**/_serverFn/**');
    await other.reload();
    await expect(other.getByRole('textbox', { name: 'Título' })).toHaveValue('Título da outra aba');
    await other.close();
  });
});

test.describe('C-14: texto apagado ou arquivado em outra aba', () => {
  test('salvar um texto apagado em outra aba mostra o aviso, mantém o conteúdo e desliga o Salvar', async ({
    page,
  }) => {
    const id = await createText(page, 'Texto que some');
    const other = await openSecondTab(page, id);
    await other.goto('/textos');
    await other.getByRole('button', { name: 'Ações do texto Texto que some' }).click();
    await other.getByRole('menuitem', { name: 'Apagar' }).click();
    await other.getByRole('button', { name: 'Apagar texto' }).click();
    // Com o diálogo aberto o fundo sai da árvore de acessibilidade: o link já "some" para o getByRole com o delete ainda no ar.
    // O diálogo só fecha depois da resposta do servidor.
    await expect(other.getByRole('alertdialog')).toBeHidden();
    await expect(other.getByRole('link', { name: 'Texto que some' })).toHaveCount(0);
    expect(await countTexts()).toBe(0);

    await page.getByRole('textbox', { name: 'Título' }).fill('Texto que some, editado');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Este texto foi apagado.' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Texto que some, editado');
    await expect(page.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
    expect(await countTexts()).toBe(0);

    // Sair ainda pergunta, porque o conteúdo não foi guardado.
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(page.getByRole('alertdialog', { name: 'Sair sem salvar?' })).toBeVisible();
    await other.close();
  });

  test('apagado em outra aba, a releitura ao voltar o foco mantém o que foi digitado, com o aviso', async ({
    page,
  }) => {
    // O relógio do teste passa da validade do cache, para voltar o foco reler o texto.
    await page.clock.install();
    const id = await createText(page, 'Texto que some');
    const other = await openSecondTab(page, id);
    await page.getByRole('textbox', { name: 'Título' }).fill('Texto que some, editado');
    await other.goto('/textos');
    await other.getByRole('button', { name: 'Ações do texto Texto que some' }).click();
    await other.getByRole('menuitem', { name: 'Apagar' }).click();
    await other.getByRole('button', { name: 'Apagar texto' }).click();
    await expect(other.getByRole('alertdialog')).toBeHidden();
    expect(await countTexts()).toBe(0);
    await other.close();

    await page.bringToFront();
    await page.clock.fastForward('00:31');
    const reread = page.waitForResponse((response) => response.url().includes('/_serverFn/'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await reread;

    await expect(page.getByRole('alert').filter({ hasText: 'Este texto foi apagado.' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Texto que some, editado');
    await expect(page.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });

  test('salvar um texto arquivado em outra aba grava e ele continua arquivado', async ({ page }) => {
    const id = await createText(page, 'Texto que descansa');
    const other = await openSecondTab(page, id);
    await other.goto('/textos');
    await other.getByRole('button', { name: 'Ações do texto Texto que descansa' }).click();
    await other.getByRole('menuitem', { name: 'Arquivar' }).click();
    await expect(other.getByRole('link', { name: 'Texto que descansa' })).toHaveCount(0);
    expect(await countArchived()).toBe(1);

    await page.getByRole('textbox', { name: 'Título' }).fill('Texto que descansa, editado');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvo');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await countArchived()).toBe(1);
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Texto que descansa, editado');
    await other.close();
  });
});

test('reabrir um texto para editar mostra a versão atual do servidor, não a do cache, sem piscar a antiga', async ({
  page,
}) => {
  const id = await createText(page, 'Título antigo');
  const other = await openSecondTab(page, id);
  await saveInOtherTab(other, 'Título novo da outra aba');

  // Sai para a lista e volta pelo histórico (navegação do cliente, com o cache da primeira aba).
  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  // Espera a lista aparecer (a tela de edição só sai de cena quando a lista carrega).
  await expect(page.getByRole('link', { name: 'Título novo da outra aba' })).toBeVisible();
  // Registra todo valor que o campo de título tiver na tela depois da volta.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __titles: string[] }).__titles = seen;
    new MutationObserver(() => {
      const input = document.getElementById('text-title') as HTMLInputElement | null;
      if (input) seen.push(input.value);
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.goBack();
  await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Título novo da outra aba');
  const seen = await page.evaluate(() => (window as unknown as { __titles: string[] }).__titles);
  expect(seen).not.toContain('Título antigo');
  await other.close();
});

// Abre o texto pela lista (histórico: lista, Detalhe, edição), com a outra aba salvando depois.
async function openFromList(page: Page, title: string) {
  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  await page.getByRole('link', { name: title, exact: true }).click();
  await page.getByRole('link', { name: 'Editar', exact: true }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue(title);
}

// Atrasa as server functions (leitura) para que a ida à lista ainda esteja pendente quando se volta.
async function slowServerFns(page: Page, ms: number) {
  await page.route('**/_serverFn/**', async (route) => {
    if (route.request().method() === 'GET') await new Promise((resolve) => setTimeout(resolve, ms));
    return route.continue();
  });
}

// Observa as leituras ao servidor. `settled`: saiu ao menos uma, todas voltaram e a tela teve dois desenhos para usá-las.
function watchReads(page: Page) {
  let sent = 0;
  let pending = 0;
  const isRead = (request: Request) => request.method() === 'GET' && request.url().includes('/_serverFn/');
  const done = (request: Request) => {
    if (isRead(request)) pending -= 1;
  };
  page.on('request', (request) => {
    if (!isRead(request)) return;
    sent += 1;
    pending += 1;
  });
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  return {
    async settled() {
      await expect.poll(() => sent > 0 && pending === 0).toBe(true);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    },
  };
}

test.describe('voltar e avançar rápido', () => {
  for (const [gap, delay] of [
    [0, 400],
    [30, 1500],
    [30, 400],
  ] as const) {
    test(`sem mudanças, termina na versão atual do servidor (intervalo ${gap} ms, atraso ${delay} ms)`, async ({
      page,
    }) => {
      const id = await createText(page, 'AAA');
      await openFromList(page, 'AAA');
      const other = await openSecondTab(page, id);
      await saveInOtherTab(other, 'AAA novo');

      await slowServerFns(page, delay);
      await page.goBack();
      // Espera fixa de propósito: o intervalo curto entre voltar e avançar é o caso testado.
      await page.waitForTimeout(gap);
      await page.goForward();
      await expect(page).toHaveURL(EDIT_URL);
      await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('AAA novo', { timeout: 10_000 });
      await expect(page.getByRole('status')).toHaveText('Salvo');
      await other.close();
    });
  }

  test('com mudanças não salvas, o digitado nunca é trocado sozinho', async ({ page }) => {
    const id = await createText(page, 'AAA');
    await openFromList(page, 'AAA');
    const other = await openSecondTab(page, id);
    await saveInOtherTab(other, 'AAA novo');

    await page.getByRole('textbox', { name: 'Título' }).fill('AAA digitado');
    await slowServerFns(page, 400);
    const reads = watchReads(page);
    await page.goBack();
    // Espera fixa de propósito: o intervalo curto entre voltar e avançar é o caso testado.
    await page.waitForTimeout(30);
    await page.goForward();
    // O aviso de saída pode surgir pela ida à lista; escolher ficar mantém a tela como está.
    const dialog = page.getByRole('alertdialog', { name: 'Sair sem salvar?' });
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Continuar editando' }).click();
    // As leituras atrasadas já chegaram: se fossem trocar o digitado, teriam trocado.
    await reads.settled();
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('AAA digitado');
    await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
    // A tela segue numa versão velha: salvar vira o aviso de outra aba, sem sobrescrever.
    await page.unroute('**/_serverFn/**');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Este texto foi salvo em outra aba.' })).toBeVisible();
    await other.reload();
    await expect(other.getByRole('textbox', { name: 'Título' })).toHaveValue('AAA novo');
    await other.close();
  });

  test('numa versão velha, salvar mostra o aviso de outra aba e não sobrescreve', async ({ page }) => {
    const id = await createText(page, 'AAA');
    await openFromList(page, 'AAA');
    const other = await openSecondTab(page, id);
    await saveInOtherTab(other, 'AAA novo');

    // Digita, e só depois a outra aba salva: a tela fica com a revisão velha e mudanças não salvas.
    await page.getByRole('textbox', { name: 'Título' }).fill('AAA da primeira');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Este texto foi salvo em outra aba.' })).toBeVisible();
    await other.reload();
    await expect(other.getByRole('textbox', { name: 'Título' })).toHaveValue('AAA novo');
    await other.close();
  });
});

test.describe('C-18: sair com mudanças', () => {
  test('pergunta; "Continuar editando" mantém tudo; "Sair sem salvar" sai', async ({ page }) => {
    await openNew(page);
    await page.getByRole('textbox', { name: 'Título' }).fill('Ainda sem salvar');
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    const dialog = page.getByRole('alertdialog', { name: 'Sair sem salvar?' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('As mudanças deste texto serão perdidas.');
    // O foco inicial é "Continuar editando": um Enter logo ao abrir não descarta nada.
    await expect(dialog.getByRole('button', { name: 'Continuar editando' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/textos\/novo$/);
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Ainda sem salvar');
    await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');

    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Sair sem salvar' }).click();
    await expect(page).toHaveURL(/\/textos$/);
    expect(await countTexts()).toBe(0);
  });

  test('sem mudanças sai direto, e depois de salvar também', async ({ page }) => {
    await openNew(page);
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(page).toHaveURL(/\/textos$/);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    await createText(page, 'Salvo e pronto', { loggedIn: true });
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(page).toHaveURL(/\/textos$/);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
  });

  test('o primeiro Salvar, mesmo com digitação durante o envio, não dispara o aviso', async ({ page }) => {
    await openNew(page);
    const notes = page.getByRole('textbox', { name: 'Notas do texto' });
    await page.getByRole('textbox', { name: 'Título' }).fill('Com digitação no envio');
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/_serverFn/**', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      await held;
      return route.continue();
    });
    await page.getByRole('button', { name: 'Salvar' }).click();
    await notes.fill('digitado durante o envio');
    release();
    await expect(page).toHaveURL(EDIT_URL);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
  });

  test('fechar ou recarregar com mudanças aciona o aviso do navegador; sem mudanças, não', async ({ page }) => {
    // O aviso é o `beforeunload` cancelável: o navegador mostra o diálogo dele. Aqui lê-se se a tela o pede.
    const asks = () =>
      page.evaluate(() => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      });
    await openNew(page);
    expect(await asks()).toBe(false);
    await page.getByRole('textbox', { name: 'Título' }).fill('Mudança');
    expect(await asks()).toBe(true);
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvo');
    expect(await asks()).toBe(false);
  });
});

test('"Novo texto" depois de salvar começa vazio, com outro ID', async ({ page }) => {
  const first = await createText(page, 'Primeiro');
  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  await page.getByRole('link', { name: 'Novo texto' }).click();
  await expect(page).toHaveURL(/\/textos\/novo$/);
  await expect(page.getByRole('heading', { name: 'Novo texto', level: 1 })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('');
  await expect(page.getByRole('status')).toHaveText('Nada salvo ainda');
  await page.getByRole('textbox', { name: 'Título' }).fill('Segundo');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL(EDIT_URL);
  const second = EDIT_URL.exec(page.url())?.[1] ?? '';
  expect(second).not.toBe(first);
  expect(await countTexts()).toBe(2);
});

test.describe('celular (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('uma coluna, sem rolagem horizontal, toque de 44 px, Salvar sempre visível e sem barra inferior', async ({
    page,
  }) => {
    await openNew(page);
    await page.getByRole('textbox', { name: 'Título' }).fill('Texto no celular');
    await page
      .getByRole('textbox', { name: 'Texto completo' })
      .fill(Array.from({ length: 60 }, (_, i) => `Esta é a frase número ${i + 1}.`).join(' '));
    await page.getByRole('button', { name: 'Dividir em frases' }).click();
    await expect(page.getByRole('button', { name: /^60 / })).toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.getByRole('navigation', { name: 'Barra inferior' })).toBeHidden();

    // Rolando até o fim e voltando ao início, o rodapé com Salvar segue na tela.
    const scrollTo = (position: 'top' | 'bottom') =>
      page.evaluate((to) => {
        const target = document.scrollingElement;
        if (target) target.scrollTop = to === 'top' ? 0 : target.scrollHeight;
        for (const el of document.querySelectorAll('main, [data-scroll]')) {
          (el as HTMLElement).scrollTop = to === 'top' ? 0 : (el as HTMLElement).scrollHeight;
        }
      }, position);
    const saveInView = async () => {
      const box = await page.getByRole('button', { name: 'Salvar' }).boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(844);
      expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
    };
    await scrollTo('bottom');
    await saveInView();
    await scrollTo('top');
    await saveInView();

    const targets = {
      Salvar: page.getByRole('button', { name: 'Salvar' }),
      Adicionar: page.getByRole('button', { name: 'Adicionar' }),
      'Nova variante': page.getByRole('button', { name: 'Nova variante' }),
      'Editar texto completo': page.getByRole('button', { name: 'Editar texto completo' }),
      Título: page.getByRole('textbox', { name: 'Título' }),
      Textos: page.getByRole('link', { name: 'Textos', exact: true }).first(),
    };
    const heights = await Promise.all(
      Object.entries(targets).map(async ([name, target]) => [name, (await target.boundingBox())?.height ?? 0] as const),
    );
    expect(heights.filter(([, height]) => height < 44)).toEqual([]);
  });
});

// Segura as respostas de um método das server functions até soltar.
async function hold(page: Page, method: 'GET' | 'POST') {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_serverFn/**', async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await held;
    return route.fallback();
  });
  return release;
}

async function leaveWithoutSaving(page: Page) {
  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sair sem salvar' }).click();
  await expect(page).toHaveURL(/\/textos$/);
}

test.describe('C-11 da 1.11b: "Sair sem salvar" durante um salvamento lento', () => {
  test('no primeiro Salvar, a resposta não puxa de volta nem mexe no histórico', async ({ page }) => {
    await openNew(page);
    await page.getByRole('textbox', { name: 'Título' }).fill('Salvo de longe');
    const release = await hold(page, 'POST');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvando…');
    await leaveWithoutSaving(page);
    const entries = await page.evaluate(() => window.history.length);

    release();
    // O servidor gravou (o enviado não se cancela): a lista relida mostra o texto.
    await expect(page.getByRole('link', { name: 'Salvo de longe' })).toBeVisible();
    await expect(page).toHaveURL(/\/textos$/);
    expect(await page.evaluate(() => window.history.length)).toBe(entries);
  });

  test('no "Concluir", a resposta que chega antes de a tela nova abrir não leva ao Detalhe', async ({ page }) => {
    await createText(page, 'Texto pronto');
    await page.locator('#wizard-step-3').click();
    await expect(page.getByRole('button', { name: 'Concluir' })).toBeVisible();
    await page.locator('#wizard-step-1').click();
    await page.getByRole('textbox', { name: 'Título' }).fill('Texto pronto, editado');
    await page.locator('#wizard-step-3').click();
    const releaseSave = await hold(page, 'POST');
    await page.getByRole('button', { name: 'Concluir' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvando…');
    // A lista fica carregando: a tela de edição segue montada quando a resposta chega.
    const releaseList = await hold(page, 'GET');
    await leaveWithoutSaving(page);
    const entries = await page.evaluate(() => window.history.length);

    releaseSave();
    await expect(page.getByRole('status')).toHaveText('Salvo');
    await expect(page).toHaveURL(/\/textos$/);
    releaseList();
    await expect(page.getByRole('link', { name: 'Texto pronto, editado' })).toBeVisible();
    await expect(page).toHaveURL(/\/textos$/);
    expect(await page.evaluate(() => window.history.length)).toBe(entries);
  });

  test('quem sai e abre "Novo texto" de novo não é puxado para o que acabou de salvar', async ({ page }) => {
    await openNew(page);
    await page.getByRole('textbox', { name: 'Título' }).fill('Salvo de longe');
    const release = await hold(page, 'POST');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvando…');
    await leaveWithoutSaving(page);
    await page.getByRole('link', { name: 'Novo texto' }).first().click();
    await expect(page.getByRole('heading', { name: 'Novo texto', level: 1 })).toBeVisible();

    const saved = page.waitForResponse((response) => response.request().method() === 'POST');
    release();
    await (await saved).finished();
    await expect.poll(countTexts).toBe(1);
    // Um giro pela tela dá tempo de a resposta ter feito o que ia fazer.
    await page.getByRole('textbox', { name: 'Título' }).fill('Outro');
    await expect(page).toHaveURL(/\/textos\/novo$/);
    await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Outro');
  });

  test('a variante nova que ganha ID na resposta não reescreve a URL de quem já saiu', async ({ page }) => {
    await createText(page, 'Texto com variante');
    await page.getByRole('button', { name: 'Nova variante' }).click();
    await page.getByRole('textbox', { name: 'Nome da variante atual' }).fill('Lenta');
    await page.getByRole('textbox', { name: 'Nome da nova variante' }).fill('Rápida');
    await page.getByRole('button', { name: 'Criar variante' }).click();
    const releaseSave = await hold(page, 'POST');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvando…');
    const releaseList = await hold(page, 'GET');
    await leaveWithoutSaving(page);

    releaseSave();
    await expect(page.getByRole('status')).toHaveText('Salvo');
    await expect(page).toHaveURL(/\/textos$/);
    releaseList();
    await expect(page.getByRole('link', { name: 'Texto com variante' })).toBeVisible();
    await expect(page).toHaveURL(/\/textos$/);
  });
});

// 1.11c, C-03 e C-04: o código do editor chega depois.
const EDITOR_CHUNK = '**/assets/text-editor-page-*';

test.describe('1.11c: o código do editor', () => {
  test('não chega na troca de tela: erro dentro do app, e "Tentar de novo" abre sem recarregar', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(/Failed to load resource|ERR_FAILED|dynamically imported module/);
    await login(page);
    await openFromMenu(page, 'Textos');
    await markPage(page);
    await page.route(EDITOR_CHUNK, (route) => route.abort('failed'));
    await page.getByRole('main').getByRole('link', { name: /Novo/ }).first().click();
    await expect(page.getByRole('alert')).toContainText('Não foi possível carregar o texto');
    await expect(menu(page, 'Textos')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await isSamePage(page)).toBe(true);

    await page.unroute(EDITOR_CHUNK);
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByRole('heading', { name: 'Novo texto', level: 1 })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Título' })).toBeVisible();
    expect(await isSamePage(page)).toBe(true);
  });

  // 1.11e: enquanto o código não chega, o formato da tela sob o cabeçalho de verdade, que não se mexe na troca.
  test('demorando na troca de tela: esqueleto sob o cabeçalho, e o editor no lugar dele', async ({ page }) => {
    await login(page);
    await openFromMenu(page, 'Textos');
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(EDITOR_CHUNK, async (route) => {
      await gate;
      await route.continue();
    });
    await page.getByRole('main').getByRole('link', { name: /Novo/ }).first().click();
    const skeleton = page.getByRole('status', { name: 'Carregando' });
    await expect(skeleton).toBeVisible();
    const title = page.getByRole('heading', { name: 'Novo texto', level: 1 });
    // A largura do título muda (o cabeçalho do editor é flex, para o número do texto); o lugar e a altura não.
    const place = async () => {
      const box = await title.boundingBox();
      return box && { x: box.x, y: box.y, height: box.height };
    };
    const before = await place();

    release();
    await expect(page.getByRole('textbox', { name: 'Título' })).toBeVisible();
    await expect(skeleton).toHaveCount(0);
    expect(await place()).toEqual(before);
  });

  // Segura o código do editor: a página carrega com o HTML do servidor e só hidrata depois do `release`.
  async function loadUnhydrated(page: Page, url: string) {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    await page.route(EDITOR_CHUNK, async (route) => {
      held += 1;
      await gate;
      await route.continue();
    });
    // Sem o `goto` do fixture, que espera a hidratação: ela só vem depois do código.
    await page.evaluate((next) => window.location.assign(next), url);
    await page.waitForURL(`**${url}`, { waitUntil: 'commit' });
    await expect.poll(() => held).toBeGreaterThan(0);
    return async () => {
      release();
      await page.waitForFunction(() =>
        Object.keys(document.querySelector('[name]') ?? {}).some((key) => key.startsWith('__reactFiber')),
      );
      await page.unroute(EDITOR_CHUNK);
    };
  }

  const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
  const save = async (page: Page) => {
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvo');
  };

  test('atrasado na carga direta de "Novo texto": o digitado antes da hidratação fica, suja a tela e é salvo', async ({
    page,
  }) => {
    await login(page);
    const hydrate = await loadUnhydrated(page, '/textos/novo');
    await field(page, 'Título').fill('digitado antes');
    await field(page, 'Fonte').fill('https://exemplo.com/a');
    await field(page, 'Tags').fill('cedo');
    await field(page, 'Texto completo').fill('One. Two.');
    await field(page, 'Notas do texto').fill('nota de antes');
    await field(page, 'Título').evaluate((node: HTMLElement & { __mark?: boolean }) => {
      node.__mark = true;
    });
    await hydrate();
    await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
    await expect(field(page, 'Título')).toHaveValue('digitado antes');
    // O código que chega não redesenha o campo.
    expect(await field(page, 'Título').evaluate((node: HTMLElement & { __mark?: boolean }) => node.__mark)).toBe(true);
    // Sair agora pergunta: o que foi digitado conta como mudança.
    await menu(page, 'Textos').click();
    await page.getByRole('button', { name: 'Continuar editando' }).click();

    await page.getByRole('button', { name: 'Dividir em frases' }).click();
    await save(page);
    await page.reload();
    await expect(field(page, 'Título')).toHaveValue('digitado antes');
    await expect(field(page, 'Fonte')).toHaveValue('https://exemplo.com/a');
    await expect(field(page, 'Notas do texto')).toHaveValue('nota de antes');
    await expect(page.getByRole('button', { name: 'Remover tag cedo' })).toBeVisible();
    await expect(page.getByText('One.', { exact: true })).toBeVisible();
  });

  test('atrasado na carga direta de "Editar": só o que mudou conta, e substitui o que o servidor renderizou', async ({
    page,
  }) => {
    const id = await createText(page, 'No servidor');
    await field(page, 'Notas do texto').fill('nota do servidor');
    await field(page, 'Texto completo').fill('One. Two.');
    await page.getByRole('button', { name: 'Dividir em frases' }).click();
    await save(page);
    await page.getByRole('button', { name: 'Próximo: traduções' }).click();
    await field(page, 'Tradução completa').fill('tradução do servidor');
    await save(page);
    const url = `/textos/${id}/editar`;

    // Sem digitar nada, a tela não fica suja.
    const untouched = await loadUnhydrated(page, url);
    await untouched();
    await expect(page.getByRole('status')).toHaveText('Salvo');

    const hydrate = await loadUnhydrated(page, url);
    await field(page, 'Título').fill('mudado antes');
    await field(page, 'Notas do texto').fill('nota mudada antes');
    await hydrate();
    await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
    await save(page);
    await page.reload();
    await expect(field(page, 'Título')).toHaveValue('mudado antes');
    await expect(field(page, 'Notas do texto')).toHaveValue('nota mudada antes');

    // O passo 2 também tem campos no HTML do servidor.
    const translate = await loadUnhydrated(page, `${url}?passo=2`);
    await field(page, 'Tradução completa').fill('tradução mudada antes');
    await field(page, 'Tradução da frase 2').fill('dois');
    await translate();
    await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
    await save(page);
    await page.reload();
    await expect(field(page, 'Tradução completa')).toHaveValue('tradução mudada antes');
    await expect(field(page, 'Tradução da frase 2')).toHaveValue('dois');
  });

  // Sem bfcache (o padrão do Playwright) e com HTML novo, o "voltar" do navegador repunha nos campos o que eles tinham.
  test('voltar por carga completa mostra o que o servidor tem agora, não o que o navegador guardou', async ({
    page,
  }) => {
    const id = await createText(page, 'Restaurado');
    await field(page, 'Notas do texto').fill('nota v1');
    await field(page, 'Texto completo').fill('One. Two.');
    await page.getByRole('button', { name: 'Dividir em frases' }).click();
    await save(page);
    const other = await openSecondTab(page, id);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    const leaveThenSaveElsewhere = async (url: string, name: string, before: string, after: string) => {
      await page.goto(url);
      await field(page, name).fill(before);
      await save(page);
      await page.goto(url);
      await page.evaluate(() => window.location.assign('/ajustes'));
      await page.waitForURL('**/ajustes');
      await other.goto(url);
      await other.waitForFunction(() =>
        Object.keys(document.querySelector('[name]') ?? {}).some((key) => key.startsWith('__reactFiber')),
      );
      await field(other, name).fill(after);
      await save(other);
      await page.goBack();
      await page.waitForFunction(() =>
        Object.keys(document.querySelector('[name]') ?? {}).some((key) => key.startsWith('__reactFiber')),
      );
      await expect(field(page, name)).toHaveValue(after);
      await expect(page.getByRole('status')).toHaveText('Salvo');
    };

    const url = `/textos/${id}/editar`;
    await leaveThenSaveElsewhere(url, 'Notas do texto', 'nota antes de sair', 'nota da outra aba');
    await leaveThenSaveElsewhere(`${url}?passo=2`, 'Tradução da frase 1', 'um antes de sair', 'um da outra aba');
    await other.close();
  });

  test('na carga direta do passo 2, os campos das frases são achados: Enter, "Próxima sem tradução" e erro', async ({
    page,
  }) => {
    const id = await createText(page, 'Passo dois');
    await field(page, 'Texto completo').fill('One. Two. Three.');
    await page.getByRole('button', { name: 'Dividir em frases' }).click();
    await save(page);
    await page.goto(`/textos/${id}/editar?passo=2`);

    await field(page, 'Tradução da frase 1').fill('um');
    await page.keyboard.press('Enter');
    await expect(field(page, 'Tradução da frase 2')).toBeFocused();

    await page.getByRole('button', { name: 'Próxima sem tradução' }).click();
    await expect(field(page, 'Tradução da frase 3')).toBeFocused();

    await field(page, 'Tradução da frase 1').fill('a'.repeat(TRANSLATION_MAX + 1));
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('alert')).toContainText('A tradução passa de');
    await expect(field(page, 'Tradução da frase 1')).toBeFocused();
  });

  test('sumido na carga direta: fica o erro do cadastro, sem laço de recarga', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource|ERR_FAILED|dynamically imported module/);
    // O servidor mandou o editor pronto e o navegador não consegue desenhá-lo: o React troca pelo erro da rota e registra a
    // recuperação (#418 ou #520, conforme o instante em que a falha chega; a causa é o `import()` que falhou).
    consoleGuard.allow(/Minified React error #(418|520)/);
    await login(page);
    await page.route(EDITOR_CHUNK, (route) => route.abort('failed'));
    let documents = 0;
    page.on('request', (request) => {
      if (request.resourceType() === 'document') documents += 1;
    });
    await page.goto('/textos/novo');
    await expect(page.getByRole('alert')).toContainText('Não foi possível carregar o texto');
    await page.waitForLoadState('networkidle');
    expect(documents).toBe(1);
  });
});
