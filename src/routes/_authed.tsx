import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import { useEffect } from 'react';
import { getSessionUser } from '@/features/auth/session.server';
import { getPlayableAudios } from '@/features/player/player.server';
import { configurePlayer, getPlayer } from '@/shared/audio/player';
import { AppShell } from '@/shared/components/app-shell/app-shell';
import { AppError } from '@/shared/components/load-failure';
import { parseSidebar, readSidebarCookie } from '@/shared/lib/sidebar';

// O motor do player não conhece o servidor: a raiz do app diz como buscar as URLs. Antes do primeiro render, porque os hooks
// leem o motor uma vez só. No servidor `getPlayer()` é `null` e isto não cria nada.
configurePlayer((variantIds) => getPlayableAudios({ data: { variantIds } }));

// Preferência de interface, não dado do usuário: leitura direta do cookie, sem server function.
const readCollapsed = createIsomorphicFn()
  .server(() => parseSidebar(getCookie('sidebar')) === 'collapsed')
  .client(() => readSidebarCookie(document.cookie) === 'collapsed');

export const Route = createFileRoute('/_authed')({
  beforeLoad: async ({ location }) => {
    const user = await getSessionUser();
    if (!user) {
      // Sessão vencida (a tela não recarrega): o áudio para, e o ponto guardado fica para a mesma conta voltar a ele.
      getPlayer()?.sessionExpired();
      throw redirect({ to: '/login', search: { redirect: location.pathname + location.searchStr } });
    }
    return { user, sidebarCollapsed: readCollapsed() };
  },
  component: AuthedLayout,
  errorComponent: AppError,
});

function AuthedLayout() {
  const { user, sidebarCollapsed } = Route.useRouteContext();
  // Conta nova (ou outra aba trocou de conta) para o áudio; a mesma conta volta pausada no ponto guardado.
  useEffect(() => {
    getPlayer()?.signIn(user.id);
  }, [user.id]);
  return (
    <AppShell initialCollapsed={sidebarCollapsed}>
      <Outlet />
    </AppShell>
  );
}
