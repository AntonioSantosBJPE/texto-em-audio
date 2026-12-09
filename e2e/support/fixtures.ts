import { test as base, expect } from '@playwright/test';

type ConsoleGuard = {
  // Para a mensagem de console que o teste provoca de propósito (ex.: o 401 do login errado).
  allow: (pattern: RegExp) => void;
};

// Qualquer erro de console, exceção da página ou violação de CSP reprova o teste (C-04).
let nextIp = 1;

export const test = base.extend<{ consoleGuard: ConsoleGuard }>({
  // O limite de tentativas de login é por IP (5 em 5 min): cada teste chega de um IP próprio.
  extraHTTPHeaders: async ({ browserName: _browser }, use) => {
    const n = nextIp++;
    await use({ 'x-forwarded-for': `10.9.${Math.floor(n / 250)}.${(n % 250) + 1}` });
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
