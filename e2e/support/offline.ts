import type { BrowserContext, Page } from '@playwright/test';

// Derruba a rede toda no instante em que a tela pede o texto (a leitura leva o id do texto na URL), deixando passar
// tudo o que veio antes (a sessão do `beforeLoad`) e qualquer chamada avulsa de outra tela. Assim a consulta já nasce
// com o navegador offline, que é onde o Query a pausava. Contar chamadas (a "primeira" é a sessão) falha no CI lento,
// quando uma chamada de fundo da tela anterior chega antes.
export async function goOfflineOnTextRead(page: Page, context: BrowserContext, textId: string) {
  await page.route('**/_serverFn/**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET' && request.url().includes(textId)) await context.setOffline(true);
    await route.continue().catch(() => undefined);
  });
}
