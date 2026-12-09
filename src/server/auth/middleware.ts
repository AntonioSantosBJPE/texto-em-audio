import { createMiddleware } from '@tanstack/react-start';
import { getRequestHeaders } from '@tanstack/react-start/server';
import { auth } from './auth';

// Toda server function usa este middleware (o script do gate confere a origem). Sem sessão → 401;
// com sessão, injeta o `userId` do servidor: nunca aceite `userId` vindo do cliente.
export const authed = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const session = await auth.api.getSession({ headers: getRequestHeaders() });
  if (!session) throw new Response('Não autenticado', { status: 401 });
  return next({ context: { userId: session.user.id } });
});
