import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import { getSessionUser } from '@/features/auth/session.server';
import { AppShell } from '@/shared/components/app-shell/app-shell';
import { AppError } from '@/shared/components/load-failure';
import { parseSidebar, readSidebarCookie } from '@/shared/lib/sidebar';

// Preferência de interface, não dado do usuário: leitura direta do cookie, sem server function.
const readCollapsed = createIsomorphicFn()
  .server(() => parseSidebar(getCookie('sidebar')) === 'collapsed')
  .client(() => readSidebarCookie(document.cookie) === 'collapsed');

export const Route = createFileRoute('/_authed')({
  beforeLoad: async ({ location }) => {
    const user = await getSessionUser();
    if (!user) throw redirect({ to: '/login', search: { redirect: location.pathname + location.searchStr } });
    return { user, sidebarCollapsed: readCollapsed() };
  },
  component: AuthedLayout,
  errorComponent: AppError,
});

function AuthedLayout() {
  const { sidebarCollapsed } = Route.useRouteContext();
  return (
    <AppShell initialCollapsed={sidebarCollapsed}>
      <Outlet />
    </AppShell>
  );
}
