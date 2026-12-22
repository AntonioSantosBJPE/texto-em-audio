import { createMiddleware } from '@tanstack/react-start';
import { toClientError } from '@/server/errors/client-error';
import { logEvent } from '@/server/log';
import { requestSessionCheck } from '@/shared/lib/session-check-request';

// Global: envolve `authed`, `validator` e o handler de toda server function, também nas chamadas do SSR. Falha
// inesperada não leva SQL nem parâmetros ao navegador (nem ao HTML, pelo dehydrate).
//
// No navegador, uma leitura recusada por sessão vencida confere a sessão antes de falhar: a conferência leva ao login e
// substitui a carga da tela, que assim não chega a mostrar o erro. Escritas falham na própria tela.
export const serverFnGuard = createMiddleware({ type: 'function' })
  .client(async ({ next, method }) => {
    try {
      return await next();
    } catch (error) {
      if (method === 'GET' && error instanceof Response && error.status === 401) await requestSessionCheck();
      throw error;
    }
  })
  .server(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      const client = toClientError(error);
      if (client.pass) throw error;
      logEvent('error', 'serverfn.failed', client.log);
      throw new Error('Falha no servidor');
    }
  });
