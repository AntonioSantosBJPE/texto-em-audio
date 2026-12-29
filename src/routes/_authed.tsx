import { createFileRoute, Outlet, redirect, useLocation, useRouter } from '@tanstack/react-router';
import { type ReactNode, useEffect } from 'react';
import { getSessionUser } from '@/features/auth/session.server';
import { configureSessionCheck, confirmSession } from '@/features/auth/session-check';
import { getPlayableAudios } from '@/features/player/player.server';
import { PlaylistTracking } from '@/features/playlist/playlist-tracking';
import { waitForPendingSaves } from '@/features/settings/pending-saves';
import { recordStudyListen, recordStudySessionBeat } from '@/features/study/study.server';
import { configurePlayer, getPlayer } from '@/shared/audio/player';
import { AppShell } from '@/shared/components/app-shell/app-shell';
import { AuthedError } from '@/shared/components/app-shell/authed-error';
import { NAV_ITEMS } from '@/shared/components/app-shell/nav-items';
import { RouteError } from '@/shared/components/load-failure';
import { forgetUser, readConfirmedUser, rememberUser } from '@/shared/lib/confirmed-user';
import { chunksLoaded, preloadScreens, watchRouteChunks } from '@/shared/lib/route-chunks';
import { registerSessionCheck } from '@/shared/lib/session-check-request';
import { readCollapsed } from '@/shared/lib/sidebar-state';
import { configureListenQueue, getListenQueue } from '@/shared/listen/listen';
import { useDeviceQueue } from '@/shared/listen/queue-singleton';
import { configureStudyQueue, getStudyQueue } from '@/shared/listen/study-queue';

// O motor do player não conhece o servidor: a raiz do app diz como buscar as URLs. Antes do primeiro render, porque os hooks
// leem o motor uma vez só. No servidor `getPlayer()` é `null` e isto não cria nada.
configurePlayer((variantIds) => getPlayableAudios({ data: { variantIds } }));
// Idem a fila de escutas: ela guarda no aparelho e reenvia; só a raiz sabe qual server function usar.
configureListenQueue((item, userId) => recordStudyListen({ data: { ...item, userId } }));
// A fila de sessões envia com `keepalive`: a requisição sobrevive ao fechar a aba (spec 1.9, C-03), pela mesma server function.
configureStudyQueue((item, userId) =>
  recordStudySessionBeat({
    data: { ...item, userId },
    fetch: (input, init) => fetch(input, { ...init, keepalive: true }),
  }),
);

export const Route = createFileRoute('/_authed')({
  beforeLoad: async ({ location, matches }) => {
    // Antes de qualquer loader: ajuste ainda por gravar sai agora, e a tela de destino (Cards, Hoje, um texto) já o lê.
    await waitForPendingSaves();
    // Só a busca mudou na mesma tela (a frase do Desvendar, um filtro): a tela de destino já estava aberta e o usuário já foi
    // conferido. Voltar ao servidor atrasa a troca e a derruba com a rede fora. Entrar numa rota, recarregar e invalidar
    // conferem de novo. A proteção dos dados não depende daqui: toda server function confere a sessão (arquitetura §6).
    const sameScreen = matches.at(-1)?.cause === 'stay' && !matches.some((match) => match.invalid);
    const known = readConfirmedUser();
    if (known !== null && (sameScreen || chunksLoaded(matches.map((match) => match.routeId)))) {
      // A troca de tela não espera: a conferência roda ao lado e leva ao login ou recarrega se for o caso.
      if (!sameScreen) void confirmSession();
      return { user: known, sidebarCollapsed: readCollapsed(), sessionFailed: false };
    }
    // Sem usuário confirmado, ou com um pedaço da tela de destino por carregar, a conferência vem antes: com a rede ou o
    // servidor fora ela falha primeiro e a pessoa vê a falha, em vez de o roteador recarregar a página.
    let user: Awaited<ReturnType<typeof getSessionUser>>;
    try {
      user = await getSessionUser();
    } catch (error) {
      // Rede ou servidor (sem sessão não lança). Sem usuário confirmado (todo o SSR cai aqui), lança: nenhum loader de tela
      // roda, nada da conta vai ao HTML nem ao cache, e `AuthedError` mostra a falha. Com usuário confirmado não se lança: a
      // casca desmontaria, e com ela a contagem da escuta e a sessão de estudo do que toca; o layout mostra a falha.
      if (known === null) throw error;
      return { user: known, sidebarCollapsed: readCollapsed(), sessionFailed: true };
    }
    if (!user) {
      // Sessão vencida (a tela não recarrega): o áudio para, e o ponto guardado fica para a mesma conta voltar a ele.
      getPlayer()?.sessionExpired();
      // Só se chega aqui com usuário confirmado por uma troca de tela, que já passou pelo aviso de saída do editor.
      forgetUser();
      throw redirect({ to: '/login', search: { redirect: location.pathname + location.searchStr } });
    }
    // Outra conta entrou em outra aba: a tela se refaz do zero, para nada da anterior ficar na memória.
    if (known !== null && known.id !== user.id) window.location.reload();
    rememberUser(user);
    return { user, sidebarCollapsed: readCollapsed(), sessionFailed: false };
  },
  component: AuthedLayout,
  errorComponent: AuthedError,
  // Sem isso, carregar o `errorComponent` adiantado tira o `Suspense` da rota e remonta a tela (`route-chunks.ts`).
  wrapInSuspense: true,
});

function AuthedLayout() {
  const { user, sidebarCollapsed, sessionFailed } = Route.useRouteContext();
  // A margem é para as telas de foco, onde a casca não dá nenhuma.
  const screen = sessionFailed ? (
    <div className="mx-auto max-w-xl px-4 py-10">
      <RouteError />
    </div>
  ) : (
    <Outlet />
  );
  return (
    <SignedInShell user={user} sidebarCollapsed={sidebarCollapsed}>
      {screen}
    </SignedInShell>
  );
}

type ShellProps = {
  user: NonNullable<ReturnType<typeof readConfirmedUser>>;
  sidebarCollapsed: boolean;
  children: ReactNode;
};

// A casca com a conta: player, filas do aparelho e conferência da sessão.
function SignedInShell({ user, sidebarCollapsed, children }: ShellProps) {
  const router = useRouter();
  // No ócio, para a troca pelo menu não precisar esperar a conferência da sessão.
  useEffect(() => {
    watchRouteChunks(router);
    const preload = () => preloadScreens(NAV_ITEMS.map((item) => item.to));
    // Safari não tem `requestIdleCallback`.
    if (window.requestIdleCallback === undefined) {
      const timer = window.setTimeout(preload, 200);
      return () => window.clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(preload, { timeout: 2_000 });
    return () => window.cancelIdleCallback(idle);
  }, [router]);
  useEffect(() => {
    configureSessionCheck({
      currentHref: () => router.history.location.pathname + router.history.location.search,
      goToLogin: (redirectTo) => router.navigate({ to: '/login', search: { redirect: redirectTo } }),
      reload: () => window.location.reload(),
      onExpired: () => getPlayer()?.sessionExpired(),
    });
    registerSessionCheck(confirmSession);
  }, [router]);
  // Só na tela Ouvir a interação sustenta o relógio da playlist pausada (D11).
  const onListenScreen = useLocation({ select: (location) => location.pathname === '/ouvir' });
  // Conta nova (ou outra aba trocou de conta) para o áudio; a mesma conta volta pausada no ponto guardado.
  useEffect(() => {
    getPlayer()?.signIn(user.id);
  }, [user.id]);
  // Cada fila do aparelho é desta conta: escutas (spec 1.7, D6), sessões de estudo (1.9, D8) e respostas (2.1b, D8).
  useDeviceQueue(getListenQueue(), user.id);
  useDeviceQueue(getStudyQueue(), user.id);
  // A das respostas e a da posição do Desvendar (4.2, D6) carregam depois da primeira tela (teto do pacote).
  useEffect(() => {
    const stops: (() => void)[] = [];
    let left = false;
    const start = (delivery: Promise<(userId: string) => () => void>) =>
      void delivery
        .then((open) => {
          if (!left) stops.push(open(user.id));
        })
        // Sem o pedaço, o que ficou guardado no aparelho espera a próxima abertura.
        .catch(() => undefined);
    start(import('@/features/cards/review-delivery').then((delivery) => delivery.startReviewDelivery));
    start(import('@/features/study/position-delivery').then((delivery) => delivery.startPositionDelivery));
    return () => {
      left = true;
      for (const stop of stops) stop();
    };
  }, [user.id]);
  // Depois de hidratar o usuário vem do servidor: sem isto a primeira troca de busca confere a sessão à toa.
  useEffect(() => {
    rememberUser(user);
  }, [user]);
  return (
    <AppShell initialCollapsed={sidebarCollapsed}>
      {children}
      <PlaylistTracking interactive={onListenScreen} />
    </AppShell>
  );
}
