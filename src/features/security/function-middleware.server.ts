import { createMiddleware } from '@tanstack/react-start';
import { toClientError } from '@/server/errors/client-error';
import { logEvent } from '@/server/log';

// Global: envolve `authed`, `validator` e o handler de toda server function, também nas chamadas do SSR. Falha
// inesperada não leva SQL nem parâmetros ao navegador (nem ao HTML, pelo dehydrate).
export const serverFnGuard = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    const client = toClientError(error);
    if (client.pass) throw error;
    logEvent('error', 'serverfn.failed', client.log);
    throw new Error('Falha no servidor');
  }
});
