import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import { parseWordColors, readWordColorsCookie, WORD_COLORS_COOKIE } from '@/shared/lib/word-colors';

// Preferência de interface, não dado do usuário: leitura direta do cookie, como o menu recolhido.
export const readWordColors = createIsomorphicFn()
  .server(() => parseWordColors(getCookie(WORD_COLORS_COOKIE)))
  .client(() => readWordColorsCookie(document.cookie));
