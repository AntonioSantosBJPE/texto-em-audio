import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import { useEffect } from 'react';
import { getSessionUser } from '@/features/auth/session.server';
import { getPlayableAudios } from '@/features/player/player.server';
import { configurePlayer, getPlayer } from '@/shared/audio/player';
import { AppShell } from '@/shared/components/app-shell/app-shell';
import { AppError } from '@/shared/components/load-failure';
import { readConfirmedUser, rememberUser } from '@/shared/lib/confirmed-user';
import { parseSidebar, readSidebarCookie } from '@/shared/lib/sidebar';

// O motor do player não conhece o servidor: a raiz do app diz como buscar as URLs. Antes do primeiro render, porque os hooks
// leem o motor uma vez só. No servidor `getPlayer()` é `null` e isto não cria nada.
configurePlayer((variantIds) => getPlayableAudios({ data: { variantIds } }));

// Preferência de interface, não dado do usuário: leitura direta do cookie, sem server function.
const readCollapsed = createIsomorphicFn()
  .server(() => parseSidebar(getCookie('sidebar')) === 'collapsed')
  .client(() => readSidebarCookie(document.cookie) === 'collapsed');

export const Route = createFileRoute('/_authed')({
  beforeLoad: async ({ location, matches }) => {
    // Só a busca mudou na mesma tela (a frase do Desvendar, um filtro): a tela de destino já estava aberta e o usuário já foi
    // conferido. Voltar ao servidor atrasa a troca e a derruba com a rede fora. Entrar numa rota, recarregar e invalidar
    // conferem de novo. A proteção dos dados não depende daqui: toda server function confere a sessão (arquitetura §6).
    const sameScreen = matches.at(-1)?.cause === 'stay' && !matches.some((match) => match.invalid);
    const known = readConfirmedUser();
    if (sameScreen && known !== null) return { user: known, sidebarCollapsed: readCollapsed() };
    const user = await getSessionUser();
    if (!user) {
      // Sessão vencida (a tela não recarrega): o áudio para, e o ponto guardado fica para a mesma conta voltar a ele.
      getPlayer()?.sessionExpired();
      throw redirect({ to: '/login', search: { redirect: location.pathname + location.searchStr } });
    }
    rememberUser(user);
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
  // Depois de hidratar o usuário vem do servidor: sem isto a primeira troca de busca confere a sessão à toa.
  useEffect(() => {
    rememberUser(user);
  }, [user]);
  return (
    <AppShell initialCollapsed={sidebarCollapsed}>
      <Outlet />
    </AppShell>
  );
}
