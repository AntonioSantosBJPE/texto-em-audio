import { createFileRoute, Outlet } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import { AppShell } from '@/shared/components/app-shell/app-shell';
import { parseSidebar, readSidebarCookie } from '@/shared/lib/sidebar';

// Preferência de interface, não dado do usuário: leitura direta do cookie, sem server function.
const readCollapsed = createIsomorphicFn()
  .server(() => parseSidebar(getCookie('sidebar')) === 'collapsed')
  .client(() => readSidebarCookie(document.cookie) === 'collapsed');

// A 0.7 acrescenta aqui a checagem de sessão.
export const Route = createFileRoute('/_authed')({
  beforeLoad: () => ({ sidebarCollapsed: readCollapsed() }),
  component: AuthedLayout,
});

function AuthedLayout() {
  const { sidebarCollapsed } = Route.useRouteContext();
  return (
    <AppShell initialCollapsed={sidebarCollapsed}>
      <Outlet />
    </AppShell>
  );
}
