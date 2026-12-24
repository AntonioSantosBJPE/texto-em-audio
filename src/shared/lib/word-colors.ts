import type { WordStatus } from '@/domain/words/count';

// Como cada status aparece sobre a palavra (spec 2.2, D19): a cor nunca é o único sinal, cada um tem um traço próprio.
// Conhecida não tem marca.
export const WORD_MARK: Record<WordStatus, string> = {
  new: 'rounded-[3px] bg-phase-desvendar/13 underline decoration-phase-desvendar decoration-solid decoration-2 underline-offset-[5px]',
  learning:
    'rounded-[3px] bg-highlight underline decoration-foreground decoration-dashed decoration-2 underline-offset-[5px]',
  known: '',
  ignored:
    'text-muted-foreground underline decoration-muted-foreground decoration-dotted decoration-2 underline-offset-[5px]',
};

export const WORD_STATUS_NAMES: Record<WordStatus, string> = {
  new: 'Nova',
  learning: 'Aprendendo',
  known: 'Conhecida',
  ignored: 'Ignorada',
};

// O nome no meio de uma linha ou lista ("conhecida").
export const statusName = (status: WordStatus) => WORD_STATUS_NAMES[status].toLocaleLowerCase('pt-BR');

// O botão "Cores das palavras" é lembrado no aparelho (D19). Cookie, para o HTML do servidor já sair como o usuário deixou.
export const WORD_COLORS_COOKIE = 'word-colors';

const ONE_YEAR = 60 * 60 * 24 * 365;

// Ligadas por padrão.
export const parseWordColors = (value: string | null | undefined): boolean => value !== 'off';

export function readWordColorsCookie(cookieHeader: string): boolean {
  const match = cookieHeader.split(';').find((part) => part.trim().startsWith(`${WORD_COLORS_COOKIE}=`));
  return parseWordColors(match?.split('=')[1]?.trim());
}

export function setWordColorsCookie(on: boolean): void {
  // biome-ignore lint/suspicious/noDocumentCookie: a troca é síncrona e a Cookie Store API não existe no happy-dom
  document.cookie = `${WORD_COLORS_COOKIE}=${on ? 'on' : 'off'}; path=/; max-age=${ONE_YEAR}; SameSite=Lax`;
}
