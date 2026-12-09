import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import type { ReactNode } from 'react';
import { parseTheme, readThemeCookie, SYSTEM_THEME_SCRIPT, type Theme } from '@/shared/lib/theme';
import appCss from '@/styles.css?url';

// Tema não é dado do usuário: leitura direta do cookie, sem server function.
const readTheme = createIsomorphicFn()
  .server((): Theme => parseTheme(getCookie('theme')))
  .client((): Theme => readThemeCookie(document.cookie));

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: () => ({ theme: readTheme() }),
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Texto em Áudio' },
    ],
    links: [
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'stylesheet', href: appCss },
    ],
  }),
  component: RootComponent,
});

function RootComponent() {
  const { theme } = Route.useRouteContext();
  return (
    <RootDocument theme={theme}>
      <Outlet />
    </RootDocument>
  );
}

export function RootDocument({ children, theme }: { children: ReactNode; theme: Theme }) {
  return (
    // O script de `system` mexe na classe antes de o React hidratar.
    <html lang="pt-BR" className={theme === 'dark' ? 'dark' : undefined} suppressHydrationWarning>
      <head>
        {theme === 'system' && <script>{SYSTEM_THEME_SCRIPT}</script>}
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
