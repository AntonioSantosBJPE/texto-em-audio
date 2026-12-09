export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = 'theme';
export const DEFAULT_THEME: Theme = 'system';

const ONE_YEAR = 60 * 60 * 24 * 365;

export function parseTheme(value: string | null | undefined): Theme {
  return THEMES.find((theme) => theme === value) ?? DEFAULT_THEME;
}

// Script do <head> para `system`: estático (sem dado do usuário), para o CSP liberar por hash.
export const SYSTEM_THEME_SCRIPT =
  "if(matchMedia('(prefers-color-scheme: dark)').matches)document.documentElement.classList.add('dark')";

export function readThemeCookie(cookieHeader: string): Theme {
  const match = cookieHeader.split(';').find((part) => part.trim().startsWith(`${THEME_COOKIE}=`));
  return parseTheme(match?.split('=')[1]?.trim());
}

function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export function setTheme(theme: Theme) {
  // biome-ignore lint/suspicious/noDocumentCookie: a troca é síncrona e a Cookie Store API é assíncrona e não existe no happy-dom
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${ONE_YEAR}; SameSite=Lax`;
  applyTheme(theme);
}

const DARK_QUERY = '(prefers-color-scheme: dark)';

// `system` acompanha o aparelho também com o app aberto. O tema vem do cookie a cada mudança, então vale o que
// `setTheme` gravou por último e `light`/`dark` não mudam. Devolve a limpeza do listener.
export function watchSystemTheme(): () => void {
  const query = matchMedia(DARK_QUERY);
  const onChange = () => {
    if (readThemeCookie(document.cookie) === 'system') applyTheme('system');
  };
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
