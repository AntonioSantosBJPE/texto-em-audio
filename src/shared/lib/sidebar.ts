export type SidebarState = 'expanded' | 'collapsed';

export const SIDEBAR_COOKIE = 'sidebar';

const ONE_YEAR = 60 * 60 * 24 * 365;

export function parseSidebar(value: string | null | undefined): SidebarState {
  return value === 'collapsed' ? 'collapsed' : 'expanded';
}

export function readSidebarCookie(cookieHeader: string): SidebarState {
  const match = cookieHeader.split(';').find((part) => part.trim().startsWith(`${SIDEBAR_COOKIE}=`));
  return parseSidebar(match?.split('=')[1]?.trim());
}

export function setSidebar(state: SidebarState) {
  // biome-ignore lint/suspicious/noDocumentCookie: a troca é síncrona e a Cookie Store API é assíncrona e não existe no happy-dom
  document.cookie = `${SIDEBAR_COOKIE}=${state}; path=/; max-age=${ONE_YEAR}; SameSite=Lax`;
}
