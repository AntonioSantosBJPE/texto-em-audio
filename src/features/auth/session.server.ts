import { createServerFn } from '@tanstack/react-start';
import { getRequestHeaders } from '@tanstack/react-start/server';
import { auth } from '@/server/auth/auth';

// Sem `authed` de propósito (exceção registrada em scripts/check-server-fns.ts): precisa responder "sem sessão"
// para o `_authed` redirecionar ao login e o `/login` saber se já há sessão.
export const getSessionUser = createServerFn().handler(async () => {
  const session = await auth.api.getSession({ headers: getRequestHeaders() });
  return session ? { id: session.user.id, email: session.user.email, name: session.user.name } : null;
});
