import { createCsrfMiddleware, createMiddleware, createServerOnlyFn } from '@tanstack/react-start';
import { env } from '@/server/env';
import { newNonce, securityHeaders, sha256Base64 } from '@/server/security/headers';
import { SYSTEM_THEME_SCRIPT } from '@/shared/lib/theme';

// Ao definir `src/start.ts`, o Start deixa de aplicar o CSRF padrão das server functions: ele volta aqui.
// Cobre também /api/* (Better Auth). A origem esperada é a do app (`APP_URL`), não a de `request.url`,
// que atrás do proxy pode ser a interna. Páginas (GET de navegação) ficam de fora: links de outros sites valem.
export const csrf = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn' || new URL(ctx.request.url).pathname.startsWith('/api/'),
  // createServerOnlyFn: o `env` valida o ambiente ao carregar, e src/start.ts entra no bundle do navegador. O
  // compilador do Start troca o corpo por um stub no cliente e o import de `@/server/env` some junto.
  origin: createServerOnlyFn((origin: string) => origin === new URL(env.APP_URL).origin),
});

// CSP e afins em toda resposta HTML, fora do dev (o Vite injeta scripts próprios no dev).
// O nonce vai no contexto da requisição para o roteador marcar os scripts inline do SSR.
export const browserHeaders = createMiddleware({ type: 'request' }).server(async ({ next }) => {
  if (import.meta.env.DEV) return next();
  const nonce = newNonce();
  const result = await next({ context: { nonce } });
  if (!result.response.headers.get('content-type')?.includes('text/html')) return result;
  const headers = securityHeaders({
    nonce,
    scriptHashes: [await sha256Base64(SYSTEM_THEME_SCRIPT)],
    storageOrigin: new URL(env.S3_ENDPOINT).origin,
  });
  for (const [name, value] of Object.entries(headers)) result.response.headers.set(name, value);
  return result;
});
