import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import { parseSidebar, readSidebarCookie } from '@/shared/lib/sidebar';

// Preferência de interface, não dado do usuário: leitura direta do cookie, sem server function.
export const readCollapsed = createIsomorphicFn()
  .server(() => parseSidebar(getCookie('sidebar')) === 'collapsed')
  .client(() => readSidebarCookie(document.cookie) === 'collapsed');
