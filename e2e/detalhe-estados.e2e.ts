import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import {
  addVariant,
  checkAxeAndScroll,
  detailUrl,
  labelVariant,
  makeText,
  patchText,
  removeSentences,
} from './support/study';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const TIMINGS: ([number, number] | null)[] = [
  [0, 1200],
  [1800, 3600],
  [4200, 5700],
];
const cta = (page: import('@playwright/test').Page, name: string) => page.getByRole('link', { name, exact: true });
const start = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Começar a desvendar' });

test.describe('C-04: cada estado do Detalhe, no navegador de verdade', () => {
  test('texto completo, em fase de estudo: trilha, ação principal, frases e estatísticas; axe e 390 px', async ({
    page,
  }) => {
    await login(page);
    const { id } = await makeText(page, 'Fase de estudo', { audio: true, timings: TIMINGS });
    await patchText('Fase de estudo', { phase: 'practicing' });
    await page.goto(detailUrl(id));

    await expect(page.getByRole('heading', { name: 'Fase de estudo', level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Fase do texto' })).toContainText('Praticando');
    await expect(page.getByRole('list', { name: 'Fases do estudo' }).locator('[aria-current=step]')).toHaveText(
      'Praticar',
    );
    await expect(cta(page, 'Desvendar')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Começar a desvendar' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Frases · 3/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Frase 1\./ })).toBeVisible();
    await expect(page.getByText('Tradução 2.')).toBeVisible();
    await expect(page.getByText('Falta')).toHaveCount(0);
    await checkAxeAndScroll(page, 'fase');
  });

  test('texto novo: "Começar a desvendar" e a trilha ainda sem fase atual', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Texto novo', { audio: true, timings: TIMINGS });
    await page.goto(detailUrl(id));
    await expect(page.getByRole('region', { name: 'Fase do texto' })).toContainText('Novo');
    await expect(start(page)).toBeVisible();
    await expect(page.getByRole('list', { name: 'Fases do estudo' }).locator('[aria-current=step]')).toHaveCount(0);
  });

  test('sem frases: a ação principal vira "Adicionar frases" e não há lista nem estatística', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Sem frases');
    await removeSentences('Sem frases', 0);
    await page.goto(detailUrl(id));
    await expect(page.getByText('Este texto ainda não tem frases.')).toBeVisible();
    await expect(cta(page, 'Adicionar frases')).toBeVisible();
    await expect(page.getByRole('link', { name: /desvendar/i })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Frases/ })).toHaveCount(0);
    await expect(page.getByText('de áudio')).toHaveCount(0);
    await checkAxeAndScroll(page, 'sem frases');
  });

  test('sem áudio: dá para desvendar lendo; o atalho leva ao passo do áudio; frases são só texto', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Sem áudio');
    await page.goto(detailUrl(id));
    await expect(page.getByText('Falta o áudio.')).toBeVisible();
    await expect(start(page)).toBeVisible();
    await expect(page.getByText('Tradução 1.')).toBeVisible();
    // Praticar e Dominar ficam desligados, com o motivo (C-17).
    const card = page.getByRole('region', { name: 'Fase do texto' });
    const reason = 'Para praticar ou dominar, envie o áudio.';
    const practice = card.getByRole('button', { name: 'Praticar', exact: true });
    const master = card.getByRole('button', { name: 'Dominar', exact: true });
    await expect(practice).toHaveAttribute('aria-disabled', 'true');
    await expect(practice).toHaveAccessibleDescription(reason);
    await expect(master).toHaveAttribute('aria-disabled', 'true');
    await expect(master).toHaveAccessibleDescription(reason);
    await expect(page.getByRole('main').getByRole('button', { name: /Frase/ })).toHaveCount(0);
    await checkAxeAndScroll(page, 'sem áudio');
    await cta(page, 'Enviar áudio').click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/editar\\?passo=3$`));
  });

  test('marcação pela metade: diz quantas faltam; a frase sem tempo não é botão', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Marcação parcial', { audio: true, timings: [TIMINGS[0] ?? null] });
    await page.goto(detailUrl(id));
    await expect(page.getByText('Falta marcar 2 de 3 frases.')).toBeVisible();
    await expect(cta(page, 'Marcar frases')).toBeVisible();
    await expect(page.getByRole('button', { name: /Frase 1\./ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Frase 2\./ })).toHaveCount(0);
    await expect(page.getByText('sem tempo')).toHaveCount(2);
    await checkAxeAndScroll(page, 'marcação parcial');
  });

  test('quatro variantes: abas com o que falta em cada outra e nome longo inteiro, sem rolar para o lado', async ({
    page,
  }) => {
    await login(page);
    const { id } = await makeText(page, 'Quatro variantes', { audio: true, timings: TIMINGS });
    const long = 'Versão lenta gravada para iniciantes que estão começando agora';
    await labelVariant('Quatro variantes', 0, 'Original');
    await addVariant('Quatro variantes', 'Com marcação a fazer', { sharedAudio: true });
    await addVariant('Quatro variantes', long);
    await addVariant('Quatro variantes', 'Vazia');
    await removeSentences('Quatro variantes', 3);
    await page.goto(detailUrl(id));

    const tabs = page.getByRole('group', { name: 'Variante' }).getByRole('button');
    await expect(tabs).toHaveCount(4);
    await expect(tabs.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(tabs.nth(1)).toContainText('falta marcação');
    await expect(tabs.nth(2)).toContainText(long);
    await expect(tabs.nth(2)).toContainText('falta áudio');
    await expect(tabs.nth(3)).toContainText('sem frases');
    await checkAxeAndScroll(page, 'quatro variantes');
  });

  test('arquivado: abre, diz "arquivado" e continua dando para estudar', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Texto arquivado', { audio: true, timings: TIMINGS });
    await patchText('Texto arquivado', { archived: true });
    await page.goto(detailUrl(id));
    await expect(page.getByRole('heading', { name: 'Texto arquivado', level: 1 })).toBeVisible();
    await expect(page.getByText(/· arquivado/)).toBeVisible();
    await expect(start(page)).toBeVisible();
    await expect(page.getByRole('button', { name: /Frase 1\./ })).toBeVisible();
    await checkAxeAndScroll(page, 'arquivado');
  });
});

test.describe('C-05: notas em Markdown', () => {
  const NOTES = [
    '# Foco do texto',
    '',
    'Um **ponto** com *ênfase* e `código`.',
    'Segunda linha, sem linha em branco.',
    '',
    '- primeiro item',
    '- segundo item',
    '',
    '> Uma citação.',
    '',
    '[exemplo](https://example.com/guia) e [perigo](javascript:alert(1))',
    '',
    '![mapa da cidade](https://example.com/mapa.png)',
    '',
    '<b>negrito em HTML</b> <img src=x onerror="alert(1)">',
    '',
    '<script>window.__notasRodou = true</script>',
  ].join('\n');

  test('cada elemento aceito aparece; HTML, imagem e javascript: não viram nada perigoso; a CSP não reclama', async ({
    page,
    consoleGuard: _guard,
  }) => {
    await login(page);
    const { id } = await makeText(page, 'Notas em Markdown', { audio: true, timings: TIMINGS });
    await patchText('Notas em Markdown', { notes: NOTES });
    await page.goto(detailUrl(id));

    const toggle = page.getByRole('button', { name: /Notas do texto/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const notes = page.locator(`#${await toggle.getAttribute('aria-controls')}`);

    // O "#" do texto nunca vira h1: abaixo do título, como h2 (o "##" é h3, logo abaixo do "Notas do texto").
    await expect(notes.getByRole('heading', { level: 2, name: 'Foco do texto' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(notes.locator('strong')).toHaveText('ponto');
    await expect(notes.locator('em')).toHaveText('ênfase');
    await expect(notes.locator('code')).toHaveText('código');
    await expect(notes.getByRole('listitem')).toHaveText(['primeiro item', 'segundo item']);
    await expect(notes.locator('blockquote')).toHaveText('Uma citação.');
    // A quebra de linha simples é mantida (o estilo a desenha).
    const wraps = await notes
      .locator('p', { hasText: 'Um ponto' })
      .evaluate((node) => getComputedStyle(node).whiteSpace);
    expect(wraps).toBe('pre-line');

    // Link abre em outra aba, sem passar a origem; imagem vira link; `javascript:` fica sem link.
    const guide = notes.getByRole('link', { name: 'exemplo' });
    await expect(guide).toHaveAttribute('href', 'https://example.com/guia');
    await expect(guide).toHaveAttribute('target', '_blank');
    await expect(guide).toHaveAttribute('rel', /noopener/);
    await expect(notes.getByRole('link', { name: 'mapa da cidade' })).toHaveAttribute(
      'href',
      'https://example.com/mapa.png',
    );
    await expect(notes.getByRole('link', { name: 'perigo' })).toHaveCount(0);
    await expect(notes.getByText('perigo')).toBeVisible();
    await expect(notes.locator('img, script, b')).toHaveCount(0);
    await expect(notes).toContainText('<b>negrito em HTML</b>');
    expect(await page.evaluate(() => (window as unknown as { __notasRodou?: boolean }).__notasRodou)).toBeUndefined();

    await checkAxeAndScroll(page, 'notas abertas');
  });
});
