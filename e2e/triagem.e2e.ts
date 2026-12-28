import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { readCardRows, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { checkAxeAndScroll, smallTouchTargets } from './support/study';
import { createText } from './support/texts';

test.setTimeout(60_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Sete palavras novas, na ordem: they, visit, wales (parece nome), the, nurse, was (forma de "be"), thin.
const BODY = 'They visit Wales. The nurse was thin.';

const term = (page: Page) => page.getByRole('heading', { level: 2 }).first();
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const block = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Vocabulário' }) });
const review = (page: Page) => page.getByRole('link', { name: /revisar triagem/ });

// Texto novo criado nesta sessão do editor: o "Concluir" do passo 3 leva ao passo 4 (D16).
async function newTextToTriage(page: Page, title: string, body = BODY, first = 'they'): Promise<string> {
  const id = await createText(page, title, { body });
  await page.locator('#wizard-step-3').click();
  await page.getByRole('button', { name: 'Concluir' }).click();
  await expect(page).toHaveURL(new RegExp(`/textos/${id}/vocabulario$`));
  await expect(term(page)).toHaveText(first);
  return id;
}

// Um atalho por vez, esperando a palavra seguinte: é o ritmo de quem tria pelo teclado.
async function press(page: Page, key: string, next: string) {
  await page.keyboard.press(key);
  await expect(term(page)).toHaveText(next);
}

// Faz a escolha e espera a releitura dos itens que a entrega dela provoca: antes disso a tela ainda é a de antes.
async function deliverAndReread(page: Page, choose: () => Promise<unknown>) {
  const reread = page.waitForResponse(
    async (response) =>
      response.request().method() === 'GET' &&
      response.url().includes('/_serverFn/') &&
      (await response.text()).includes('suggestIgnore'),
  );
  await choose();
  await reread;
  // A resposta ainda vira estado na tela, e o que se quer provar é que nada muda.
  await page.waitForTimeout(500);
}

test('agrupar não desfaz a sessão: a lista, a posição e os atalhos continuam depois da releitura', async ({ page }) => {
  await login(page);
  await newTextToTriage(page, 'Agrupar com base nova', 'They went home. She goes out.');
  await press(page, 'k', 'went');
  await deliverAndReread(page, () => page.getByRole('button', { name: 'Agrupar com “go”' }).click());
  await expect(term(page)).toHaveText('go');
  await expect(page.getByText('2 / 6').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /têm uma decisão/ })).toHaveCount(0);
  await expect(page.locator('body')).not.toBeFocused();
  await press(page, 'k', 'home');
});

test('a forma agrupada nesta visita continua na lista, decidida e com a base', async ({ page }) => {
  await login(page);
  await newTextToTriage(page, 'Voltar à forma agrupada', 'Cat cats dog home.', 'cat');
  await press(page, 'k', 'cats');
  await page.keyboard.press('g');
  const base = page.getByRole('dialog').getByRole('textbox', { name: 'Buscar ou digitar a palavra base' });
  await base.fill('cat');
  await deliverAndReread(page, () => base.press('Enter'));
  await expect(term(page)).toHaveText('dog');
  await expect(page.getByText('1 já no seu dicionário')).toHaveCount(0);
  await press(page, 'ArrowLeft', 'cats');
  await expect(page.getByText('forma de “cat”')).toBeVisible();
  await expect(page.locator('body')).not.toBeFocused();
  await press(page, 'i', 'dog');
  await expect(page.getByText('2 sem decisão')).toBeVisible();
});

test('recarregar com escolha ainda não entregue abre na próxima sem decisão, sem piscar a decidida', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource/);
  await login(page);
  await newTextToTriage(page, 'Recarregar antes de entregar');
  // Só a gravação cai: a escolha fica guardada no aparelho.
  await page.route('**/_serverFn/**', (route) =>
    route.request().method() === 'POST' ? route.abort('connectionfailed') : route.continue(),
  );
  await press(page, 'k', 'visit');
  // Anota toda palavra que o cartão chegar a mostrar, desde o HTML do servidor.
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { __terms: seen });
    new MutationObserver(() => {
      const text = document.querySelector('h2')?.textContent;
      if (text && seen.at(-1) !== text) seen.push(text);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.reload();
  await expect(term(page)).toHaveText('visit');
  await expect(page.getByText('6 sem decisão')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __terms: string[] }).__terms)).toEqual(['visit']);
});

test('a triagem inteira pelo teclado, do fim do cadastro ao detalhe', async ({ page }) => {
  await login(page);
  const id = await newTextToTriage(page, 'Triagem pelo teclado');
  await expect(page.getByText('7 sem decisão')).toBeVisible();
  await press(page, 'k', 'visit');
  await press(page, 'a', 'wales');
  await expect(page.getByText('Parece nome próprio. Sugestão: ignorar.')).toBeVisible();
  await press(page, 'i', 'the');
  await press(page, 'ArrowLeft', 'wales');
  await press(page, 'ArrowRight', 'the');
  await press(page, 'k', 'nurse');
  await press(page, 'a', 'was');

  await page.keyboard.press('g');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Buscar ou digitar a palavra base' })).toBeFocused();
  await expect(dialog.getByRole('button', { name: /Criar “be”/ })).toBeVisible();
  await page.keyboard.press('Enter');
  // A base que ainda não existia toma o lugar da forma e pede a decisão na hora.
  await expect(term(page)).toHaveText('be');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await press(page, 'k', 'thin');
  await page.keyboard.press('k');

  await expect(heading(page, 'Triagem concluída')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Marcar restantes como conhecidas' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Concluir triagem' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
  // O botão sumiu com a tela: o foco vai para o título do Detalhe.
  await expect(heading(page, 'Triagem pelo teclado')).toBeFocused();
  await expect(block(page)).toContainText('66%');
  await expect(block(page)).toContainText('6 palavras');
  await expect(block(page)).toContainText('4 conhecidas');
  await expect(block(page)).toContainText('2 aprendendo');
  await expect(block(page)).toContainText('0 novas');
  await expect(block(page)).toContainText('1 ignorada');
  await expect(review(page)).toHaveCount(0);

  // O que foi escolhido está no servidor, não só na fila do aparelho.
  await page.reload();
  await expect(block(page)).toContainText('4 conhecidas');
  await expect(block(page)).toContainText('2 aprendendo');
});

test('a volta pelo alto e o "Ir para o texto" também levam o foco ao título do Detalhe', async ({ page }) => {
  await login(page);
  const id = await newTextToTriage(page, 'Saídas da triagem', 'Cat.', 'cat');
  await page.getByRole('link', { name: 'Voltar para Saídas da triagem' }).focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Saídas da triagem')).toBeFocused();

  // Sem palavra nova, a tela só oferece "Ir para o texto".
  await page.goto(`/textos/${id}/vocabulario`);
  await expect(term(page)).toHaveText('cat');
  await deliverAndReread(page, () => page.keyboard.press('k'));
  await page.reload();
  await page.getByRole('button', { name: 'Ir para o texto' }).focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Saídas da triagem')).toBeFocused();
});

test('o foco no título vale só na chegada: voltar e recarregar não mexem na rolagem', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 568 });
  await login(page);
  const id = await newTextToTriage(page, 'Foco uma vez só');
  await page.getByRole('button', { name: 'Deixar para depois' }).click();
  const title = heading(page, 'Foco uma vez só');
  await expect(title).toBeFocused();
  await expect(review(page)).toBeVisible();

  // O roteador só guarda a rolagem de quem já disparou `scroll`, que o navegador entrega no quadro seguinte: clicar
  // antes disso perde a posição. A escuta dele é na captura do documento, então já rodou quando esta resolve.
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        addEventListener('scroll', () => done(), { once: true });
        (document.activeElement as HTMLElement).blur();
        window.scrollTo(0, document.documentElement.scrollHeight);
      }),
  );
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(0);
  // Clique sem rolar até o link, para a rolagem guardada ser a do fim.
  await page.getByRole('link', { name: 'Editar' }).evaluate((link: HTMLElement) => link.click());
  await expect(page).toHaveURL(new RegExp(`/textos/${id}/editar`));
  await expect(page.locator('#wizard-step-1')).toBeVisible();
  await page.goBack();
  await expect(review(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled);
  await expect(title).not.toBeFocused();

  await page.reload();
  await expect(review(page)).toBeVisible();
  await expect(title).not.toBeFocused();
});

test('sair no meio guarda o que foi decidido; o detalhe reabre só o que falta', async ({ page }) => {
  await login(page);
  const id = await newTextToTriage(page, 'Triagem pela metade');
  await press(page, 'k', 'visit');
  await press(page, 'a', 'wales');
  await page.getByRole('button', { name: 'Deixar para depois' }).click();
  await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
  await expect(heading(page, 'Triagem pela metade')).toBeFocused();
  await expect(review(page)).toHaveText('5 novas · revisar triagem');

  await page.reload();
  await review(page).click();
  await expect(term(page)).toHaveText('wales');
  await expect(page.getByText('5 sem decisão')).toBeVisible();
  await expect(page.getByText('2 já no seu dicionário')).toBeVisible();

  // Voltar pelo histórico e reabrir não traz a lista de antes.
  await press(page, 'i', 'the');
  await page.goBack();
  await expect(review(page)).toHaveText('4 novas · revisar triagem');
  await page.goForward();
  await expect(term(page)).toHaveText('the');
  await expect(page.getByText('4 sem decisão')).toBeVisible();

  await page.getByRole('button', { name: 'Marcar restantes como conhecidas' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Marcar 4 palavras como conhecidas?' })).toBeVisible();
  await page.getByRole('button', { name: 'Marcar como conhecidas' }).click();
  await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
  await expect(heading(page, 'Triagem pela metade')).toBeFocused();
  await expect(block(page)).toContainText('0 novas');
  await expect(review(page)).toHaveCount(0);
});

test('a tela, os diálogos e o bloco passam no axe nos dois temas e larguras, com alvos de toque', async ({ page }) => {
  await login(page);
  const id = await newTextToTriage(page, 'Triagem acessível');
  await checkAxeAndScroll(page, 'triagem');
  await press(page, 'k', 'visit');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('navigation', { name: 'Menu inferior' })).toHaveCount(0);
  expect(await smallTouchTargets(page)).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.keyboard.press('g');
  await expect(page.getByRole('dialog')).toBeVisible();
  await checkAxeAndScroll(page, 'diálogo agrupar');
  // Com diálogo aberto o atalho não decide nada.
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).focus();
  await page.keyboard.press('k');
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0);
  await expect(term(page)).toHaveText('visit');
  await expect(page.getByText('6 sem decisão')).toBeVisible();

  await page.getByRole('button', { name: 'Marcar restantes como conhecidas' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await checkAxeAndScroll(page, 'confirmar restantes');
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Deixar para depois' }).click();
  await expect(review(page)).toBeVisible();
  await checkAxeAndScroll(page, 'detalhe com vocabulário');
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await review(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto(`/textos/${id}/vocabulario`);
  await page.getByRole('button', { name: 'ver quais' }).click();
  await expect(page.getByRole('dialog', { name: /Já no seu dicionário/ })).toBeVisible();
  await checkAxeAndScroll(page, 'já no dicionário');
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0);
  for (let left = 6; left > 0; left -= 1) {
    // biome-ignore lint/performance/noAwaitInLoops: uma decisão por vez, na ordem
    await page.keyboard.press('k');
    await expect(page.getByText(left === 1 ? 'todas decididas' : `${left - 1} sem decisão`)).toBeVisible();
  }
  await expect(heading(page, 'Triagem concluída')).toBeVisible();
  await checkAxeAndScroll(page, 'triagem concluída');
});

const offer = (page: Page) => page.locator('[data-card-offer]');
const addOffered = (page: Page) => page.getByRole('button', { name: 'Adicionar a frase aos cards' });
const cardCount = async () => (await readCardRows()).length;

test('4.7 C-04: "Aprender" oferece a frase da palavra anterior; clique e C criam os cards; outra decisão a tira', async ({
  page,
}) => {
  await login(page);
  await newTextToTriage(page, 'Oferta de cards');
  await press(page, 'k', 'visit');
  await expect(offer(page)).toHaveCount(0);
  await press(page, 'a', 'wales');
  await expect(offer(page)).toContainText('visit marcada para aprender');
  await expect(offer(page)).toContainText('They visit Wales.');
  expect(await cardCount()).toBe(0);
  await addOffered(page).click();
  await expect(page.getByRole('button', { name: 'Frase nos cards' })).toBeFocused();
  expect(await cardCount()).toBe(2);
  await press(page, 'i', 'the');
  await expect(offer(page)).toHaveCount(0);
  await press(page, 'k', 'nurse');
  await press(page, 'a', 'was');
  await expect(offer(page)).toContainText('The nurse was thin.');
  await page.keyboard.press('c');
  await expect(page.getByRole('button', { name: 'Frase nos cards' })).toBeVisible();
  expect(await cardCount()).toBe(4);
  // A frase de "was" já entrou: não há o que oferecer.
  await press(page, 'a', 'thin');
  await expect(offer(page)).toHaveCount(0);
});

test('4.7 C-07: sem conseguir adicionar, a palavra segue em Aprender e dá para tentar de novo', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource|Failed to fetch|net::ERR/);
  await login(page);
  await newTextToTriage(page, 'Oferta sem rede');
  await press(page, 'a', 'visit');
  await page.route('**/_serverFn/**', (route) =>
    route.request().postData()?.includes('sentenceId') ? route.abort() : route.continue(),
  );
  await addOffered(page).click();
  await expect(page.getByText('Não foi possível adicionar.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'they' })).toContainText('aprendendo');
  expect(await cardCount()).toBe(0);
  await page.unroute('**/_serverFn/**');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('button', { name: 'Frase nos cards' })).toBeFocused();
  expect(await cardCount()).toBe(2);
});

// Os botões do cartão e do rodapé: posição na tela e se o ponteiro chega neles (nada por cima).
const controls = (page: Page) =>
  page.evaluate(() => {
    const names = ['Conhecida', 'Aprender', 'Ignorar', 'Agrupar', 'Palavra anterior', 'Próxima palavra'];
    const footer = ['Marcar restantes como conhecidas', 'Deixar para depois'];
    return [...document.querySelectorAll<HTMLButtonElement>('main button')].flatMap((button) => {
      const name = button.getAttribute('aria-label') ?? button.textContent?.trim().replace(/[KAIG]$/i, '') ?? '';
      if (!(names.includes(name) || footer.includes(name))) return [];
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const inside = box.y >= 0 && box.bottom <= window.innerHeight;
      return [
        {
          name,
          x: Math.round(box.x),
          y: Math.round(box.y + window.scrollY),
          covered: inside && hit !== null && !button.contains(hit),
        },
      ];
    });
  });

for (const size of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
]) {
  test(`4.7 C-05: a ${size.width}px, a oferta não move o cartão nem os botões e não cobre controle`, async ({
    page,
  }) => {
    await login(page);
    await newTextToTriage(page, `Oferta a ${size.width}`);
    await page.setViewportSize(size);
    // A mesma palavra na tela, sem a oferta e com ela.
    await press(page, 'a', 'visit');
    await expect(offer(page)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const withOffer = await controls(page);
    // Sem a faixa na tela: se ela ocupasse espaço, cartão e botões andariam ao tirá-la (e ao voltar).
    await offer(page).evaluate((element) => {
      element.style.display = 'none';
    });
    const without = await controls(page);
    await offer(page).evaluate((element) => {
      element.style.display = '';
    });
    expect(withOffer.map(({ name, x, y }) => ({ name, x, y }))).toEqual(
      without.map(({ name, x, y }) => ({ name, x, y })),
    );
    // E o que estava livre continua livre (o rodapé preso já cobre o seu, com ou sem faixa).
    expect(withOffer.filter((each) => each.covered)).toEqual(without.filter((each) => each.covered));
    // Nenhum controle fica sem como ser tocado: rolado até o meio, o ponteiro chega nele.
    for (const each of withOffer) {
      const button = page
        .locator('main button')
        .filter({ hasText: each.name })
        .or(page.getByRole('button', { name: each.name, exact: true }))
        .first();
      // biome-ignore lint/performance/noAwaitInLoops: um botão por vez, rolando a mesma página
      await button.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      expect(
        await button.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }),
        each.name,
      ).toBe(true);
    }
    expect((await addOffered(page).boundingBox())?.height).toBeGreaterThanOrEqual(size.width < 621 ? 44 : 30);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/oferta-${size.width}.png` });
  });
}

test('4.7: na última palavra marcada como Aprender a oferta continua, sem cobrir o "Concluir triagem"', async ({
  page,
}) => {
  await login(page);
  await newTextToTriage(page, 'Oferta no fim');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const next of ['visit', 'wales', 'the', 'nurse', 'was', 'thin']) {
    // biome-ignore lint/performance/noAwaitInLoops: uma palavra por vez
    await press(page, 'k', next);
  }
  await page.keyboard.press('a');
  const finish = page.getByRole('button', { name: 'Concluir triagem' });
  await expect(finish).toBeVisible();
  await expect(offer(page)).toContainText('thin marcada para aprender');
  const hit = () =>
    finish.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    });
  expect(await hit()).toBe(true);
  await addOffered(page).click();
  await expect(page.getByRole('button', { name: 'Frase nos cards' })).toBeFocused();
  expect(await cardCount()).toBe(2);
  expect(await hit()).toBe(true);
});

test('4.7: sem espaço no celular, a oferta abaixo do cartão é anunciada, alcançada pelo teclado e não muda de lugar', async ({
  page,
}) => {
  await login(page);
  await newTextToTriage(page, 'Oferta sem espaço');
  await page.setViewportSize({ width: 390, height: 600 });
  const region = page.locator('p[aria-live="polite"]', { hasText: /aos cards|nos cards/ });
  await press(page, 'a', 'visit');
  await expect(region).toHaveText('Dá para adicionar a frase de “they” aos cards.');
  const footer = page.getByRole('button', { name: 'Marcar restantes como conhecidas' }).locator('..');
  await expect(footer.locator('[data-card-offer]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Próxima palavra' }).focus();
  await page.keyboard.press('Tab');
  await expect(addOffered(page)).toBeFocused();
  const reachable = () =>
    addOffered(page).evaluate((element) => {
      const box = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    });
  expect(await reachable(), 'o botão focado não fica sob o rodapé').toBe(true);

  const top = () => offer(page).evaluate((element) => Math.round(element.getBoundingClientRect().top + window.scrollY));
  const before = await top();
  for (const y of [10_000, 0, 200, 0]) {
    // biome-ignore lint/performance/noAwaitInLoops: rolagens em sequência
    await page.evaluate((to) => window.scrollTo(0, to), y);
    expect(await top()).toBe(before);
  }
  await page.keyboard.press('c');
  await expect(region).toHaveText('A frase de “they” está nos cards.');
});

const GROUPED = 'Dogs run. Cat sleeps. Cats run.';

// "cats" como forma de "cat", que já é conhecida: nenhum item relido aponta mais para "Cats run.".
async function groupCats(page: Page) {
  await page.keyboard.press('g');
  const base = page.getByRole('dialog').getByRole('textbox', { name: 'Buscar ou digitar a palavra base' });
  await base.fill('cat');
  await deliverAndReread(page, () => base.press('Enter'));
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function toCats(page: Page, title: string) {
  await login(page);
  await newTextToTriage(page, title, GROUPED, 'dogs');
  for (const next of ['run', 'cat', 'sleeps', 'cats']) {
    // biome-ignore lint/performance/noAwaitInLoops: uma palavra por vez
    await press(page, 'k', next);
  }
}

test('4.7 C-04: depois de agrupar, a faixa mostra que a frase entrou nos cards', async ({ page }) => {
  await toCats(page, 'Agrupar e adicionar');
  await groupCats(page);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('a');
  await expect(offer(page)).toContainText('Cats run.');
  await page.keyboard.press('c');
  await expect.poll(cardCount).toBe(2);
  await expect(page.getByRole('button', { name: 'Frase nos cards' })).toBeVisible();
});

test('4.7 C-04: depois de agrupar, a frase que já está nos cards não é oferecida de novo', async ({ page }) => {
  await toCats(page, 'Agrupar já nos cards');
  await page.keyboard.press('a');
  await expect(offer(page)).toContainText('Cats run.');
  await page.keyboard.press('c');
  await expect(page.getByRole('button', { name: 'Frase nos cards' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await groupCats(page);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('a');
  await expect(page.getByRole('listitem').filter({ hasText: /^cat/ }).first()).toContainText('aprendendo');
  await expect(offer(page)).toHaveCount(0);
});
