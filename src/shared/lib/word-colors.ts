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
