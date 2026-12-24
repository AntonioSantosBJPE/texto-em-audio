import { mediaHook } from '@/shared/lib/use-phone';

// Lista e palavra em telas separadas: o complemento exato de `words:` (styles.css).
export const useIsOneColumn = mediaHook('not all and (min-width: 1000px)');
