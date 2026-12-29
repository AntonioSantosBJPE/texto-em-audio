import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { E2E_USER } from './support/env';
import { expect, test } from './support/fixtures';
import { detailUrl, expectDetail, makeText } from './support/study';
import { expectSentence, next, pathOf, previous, readPhase, search, sentenceText, unravelUrl } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// O que cada chamada à server function devolveu: a conferência do que chega do servidor é pelo conteúdo, não pelo endereço.
const serverBodies = (page: Page) => {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/_serverFn/')) bodies.push(response.text().catch(() => ''));
  });
  return async () => Promise.all(bodies);
};

test.describe('C-11: passar por todas as frases, terminar e ver de novo', () => {
  test('do Detalhe ao fim e de volta à primeira, e só o começo muda a fase', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Percurso completo', { sentences: 4 });
    expect(await readPhase('Percurso completo')).toBe('new');

    await page.goto(detailUrl(id));
    await page.getByRole('button', { name: 'Começar a desvendar' }).click();
    // A URL diz a frase desde a primeira: sem `frase` ela pede a última vista.
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/desvendar\\?frase=1$`));
    await expectSentence(page, 1);
    await expect(previous(page)).toHaveAttribute('aria-disabled', 'true');

    for (const n of [2, 3, 4]) {
      // biome-ignore lint/performance/noAwaitInLoops: a navegação é em ordem
      await next(page).click();
      await expectSentence(page, n);
      expect(search(page)).toEqual({ frase: String(n) });
    }
    await expect(next(page)).toHaveText('Concluir');
    await next(page).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Você chegou ao fim das 4 frases' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ouvir' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Ver de novo' }).click();
    await expectSentence(page, 1);
    expect(search(page)).toEqual({ frase: '1' });
    // Só o "Começar a desvendar" mudou a fase; terminar e rever não mexeram mais (1.8).
    expect(await readPhase('Percurso completo')).toBe('unraveling');
  });
});

test.describe('C-12: a URL guarda a frase', () => {
  test('recarregar mantém a frase; o Voltar do navegador sai da tela, sem refazer as frases', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'URL da frase', { sentences: 4 });
    await page.goto(detailUrl(id));
    await page.getByRole('button', { name: 'Começar a desvendar' }).click();
    await next(page).click();
    await next(page).click();
    await expectSentence(page, 3);
    expect(search(page)).toEqual({ frase: '3' });

    await page.reload();
    await expectSentence(page, 3);
    expect(search(page)).toEqual({ frase: '3' });

    // Cada troca substituiu a entrada: um Voltar só já está no Detalhe.
    await page.goBack();
    await expectDetail(page, 'URL da frase');
    expect(pathOf(page)).toBe(`/textos/${id}`);
  });

  test('trocar de frase (botões, setas e lista) não busca nada do texto no servidor', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Sem servidor', { sentences: 4 });
    await page.goto(unravelUrl(id));
    await expectSentence(page, 1);
    const bodies = serverBodies(page);

    await next(page).click();
    await expectSentence(page, 2);
    await page.keyboard.press('ArrowRight');
    await expectSentence(page, 3);
    await page.keyboard.press('ArrowLeft');
    await expectSentence(page, 2);
    await previous(page).click();
    await expectSentence(page, 1);
    await page
      .getByRole('complementary', { name: 'Frases' })
      .getByRole('button', { name: /Frase 4\./ })
      .click();
    await expectSentence(page, 4);
    await next(page).click();
    await expect(page.getByRole('heading', { name: 'Você chegou ao fim das 4 frases' })).toBeVisible();
    await page.getByRole('button', { name: 'Ver de novo' }).click();
    await expectSentence(page, 1);
    // Trocar de frase só grava a posição: nenhuma resposta traz frase, tradução ou título, e a casca não confere a sessão de
    // novo (a resposta dessa conferência leva o e-mail da conta).
    const answers = await bodies();
    expect(
      answers.filter((body) => /Frase \d|Sem servidor|Tradução/.test(body) || body.includes(E2E_USER.email)),
    ).toEqual([]);
  });

  test('com o servidor fora do ar, trocar de frase continua funcionando', async ({ page, consoleGuard }) => {
    // O envio da posição falha e fica na fila do aparelho.
    consoleGuard.allow(/Failed to load resource|ERR_FAILED|Failed to fetch/);
    await login(page);
    const { id } = await makeText(page, 'Rede caída', { sentences: 3 });
    await page.goto(unravelUrl(id));
    await expectSentence(page, 1);
    await page.route('**/_serverFn/**', (route) => route.abort());
    await next(page).click();
    await expectSentence(page, 2);
    await page.keyboard.press('ArrowRight');
    await expectSentence(page, 3);
    await page.keyboard.press('ArrowLeft');
    await expectSentence(page, 2);
    expect(search(page)).toEqual({ frase: '2' });
    await expect(page.getByText('Não foi possível carregar a página')).toHaveCount(0);
  });

  test('frase inválida, além do fim e variante apagada: a URL passa a dizer o que a tela mostra', async ({ page }) => {
    // Sem um número que valha, a tela retoma a última frase vista.
    await login(page);
    const { id } = await makeText(page, 'URL estranha', { sentences: 3 });
    await page.goto(`/textos/${id}/desvendar?frase=lixo`);
    await expectSentence(page, 1);
    await expect.poll(() => search(page)).toEqual({ frase: '1' });
    await page.goto(`/textos/${id}/desvendar?frase=99`);
    await expectSentence(page, 3);
    expect(search(page)).toEqual({ frase: '3' });
    await page.goto(`/textos/${id}/desvendar?variante=${'0'.repeat(8)}-0000-7000-8000-000000000000`);
    // O número era de uma variante que não existe: vale a última frase desta, a 3.
    await expectSentence(page, 3);
    await expect.poll(() => search(page)).toEqual({ frase: '3' });
  });
});

test.describe('"Textos" depois do Desvendar', () => {
  test('lista com filtros, Detalhe, Desvendar, Voltar: "Textos" volta com os filtros', async ({ page }) => {
    await login(page);
    await makeText(page, 'Origem da lista', { sentences: 3 });
    await makeText(page, 'Outro texto', { sentences: 2 });
    await page.goto('/textos?busca=Origem');
    await page.getByRole('link', { name: 'Origem da lista' }).click();
    await page.getByRole('button', { name: 'Começar a desvendar' }).click();
    await next(page).click();
    await expectSentence(page, 2);
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expectDetail(page, 'Origem da lista');
    await page.locator('#conteudo').getByRole('link', { name: 'Textos', exact: true }).click();
    await expect(page).toHaveURL(/\/textos\?busca=Origem$/);
    await expect(page.getByRole('link', { name: 'Origem da lista' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Outro texto' })).toHaveCount(0);
  });

  test('duas idas e voltas e o painel de fim: "Textos" ainda volta com os filtros', async ({ page }) => {
    await login(page);
    await makeText(page, 'Origem duas vezes', { sentences: 2 });
    await page.goto('/textos?busca=Origem');
    await page.getByRole('link', { name: 'Origem duas vezes' }).click();
    await page.getByRole('button', { name: 'Começar a desvendar' }).click();
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await page.getByRole('link', { name: 'Continuar desvendando' }).click();
    await next(page).click();
    await next(page).click();
    await page.getByRole('link', { name: 'Voltar ao texto' }).last().click();
    await page.locator('#conteudo').getByRole('link', { name: 'Textos', exact: true }).click();
    await expect(page).toHaveURL(/\/textos\?busca=Origem$/);
  });

  test('aberto por link direto, o Detalhe depois do Desvendar abre a lista sem filtros', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Link direto', { sentences: 2 });
    await page.goto(unravelUrl(id));
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await page.locator('#conteudo').getByRole('link', { name: 'Textos', exact: true }).click();
    await expect(page).toHaveURL(/\/textos$/);
  });
});

test('o texto aparece com o título e o idioma de cada frase', async ({ page }) => {
  await login(page);
  const { id } = await makeText(page, 'Idiomas da tela', { sentences: 2 });
  await page.goto(unravelUrl(id));
  await expect(page.getByRole('heading', { name: 'Idiomas da tela', level: 1 })).toHaveAttribute('lang', 'en');
  await expect(sentenceText(page)).toHaveAttribute('lang', 'en');
});
