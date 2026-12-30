import { test as base, expect, type Locator, type Page } from '@playwright/test';

// O React marca os nós que hidratou com `__reactFiber$…`: sem JavaScript (ex.: CSP barrando o script) isso nunca
// aparece e o teste falha, em vez de passar só com o HTML do servidor.
// Todo controle da página, não só o primeiro nó: a casca hidrata antes do pedaço lazy da tela, e o clique dado nesse
// intervalo se perde.
// Depois de um `goto` com `waitUntil: 'commit'` o `<body>` pode não existir: a lista sai vazia e a espera continua.
export async function waitForHydration(page: Page) {
  await page.waitForFunction(
    () => {
      const hydrated = (node: Element) => Object.keys(node).some((k) => k.startsWith('__reactFiber'));
      return (
        [...document.querySelectorAll('body *')].some(hydrated) &&
        [...document.querySelectorAll('body :is(a[href], button, input, select, textarea)')].every(hydrated)
      );
    },
    undefined,
    { timeout: 10_000 },
  );
}

// Para o teste que segura o código de um pedaço da tela: espera só o controle que ele vai usar.
export const waitForControl = (control: Locator) =>
  expect.poll(() => control.evaluate((node) => Object.keys(node).some((k) => k.startsWith('__reactFiber')))).toBe(true);

// Cada carga completa (goto, reload) só termina depois da hidratação; navegação pelo cliente já é React.
function loadHydrated(page: Page) {
  const goto = page.goto.bind(page);
  const reload = page.reload.bind(page);
  page.goto = async (...args: Parameters<Page['goto']>) => {
    const response = await goto(...args);
    await waitForHydration(page);
    return response;
  };
  page.reload = async (...args: Parameters<Page['reload']>) => {
    const response = await reload(...args);
    await waitForHydration(page);
    return response;
  };
  return page;
}

type ConsoleGuard = {
  // Para a mensagem de console que o teste provoca de propósito (ex.: o 401 do login errado).
  allow: (pattern: RegExp) => void;
};

// Qualquer erro de console, exceção da página ou violação de CSP reprova o teste (C-04).
let nextIp = 1;

export const test = base.extend<{ consoleGuard: ConsoleGuard }>({
  // As outras abas do teste seguem a mesma regra.
  page: async ({ page }, use) => {
    const context = page.context();
    const newPage = context.newPage.bind(context);
    context.newPage = async () => loadHydrated(await newPage());
    await use(loadHydrated(page));
  },
  // O limite de tentativas de login é por IP (5 em 5 min): cada teste chega de um IP próprio.
  // O trabalhador entra na conta: um teste que falha reinicia o trabalhador (e o contador), e sem isso o IP se repetiria.
  extraHTTPHeaders: async ({ browserName: _browser }, use, testInfo) => {
    const n = nextIp++;
    await use({
      'x-forwarded-for': `10.${9 + Math.floor(testInfo.workerIndex / 250)}.${testInfo.workerIndex % 250}.${(n % 250) + 1}`,
    });
  },
  consoleGuard: [
    async ({ page }, use) => {
      const problems: string[] = [];
      const allowed: RegExp[] = [];
      // O binding sobrevive às navegações; um array na página se perderia a cada uma.
      await page.exposeFunction('__reportCsp', (detail: string) => {
        problems.push(`CSP violada: ${detail}`);
      });
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          void (window as unknown as { __reportCsp: (detail: string) => Promise<void> }).__reportCsp(
            `${event.violatedDirective} ${event.blockedURI}`,
          );
        });
      });
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`${message.text()} (${message.location().url})`);
      });
      page.on('pageerror', (error) => {
        problems.push(`exceção: ${error.message}`);
      });
      await use({ allow: (pattern) => allowed.push(pattern) });
      expect(
        problems.filter((problem) => !allowed.some((pattern) => pattern.test(problem))),
        'erros de console ou de CSP',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
