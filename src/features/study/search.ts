import { z } from 'zod';

// `?variante=<id>`: qualquer outro valor (vazio, comprido demais, de outro tipo) é ignorado e abre a primeira variante.
const variantSearch = z.string().min(1).max(100).optional().catch(undefined);

export const detailSearch = z.object({ variante: variantSearch });

// O Praticar guarda só a variante: a posição do áudio não vai para a URL.
export const practiceSearch = detailSearch;

// `?frase=<número>`: inteiro de 1 em diante, como número ou texto de dígitos. O resto é ignorado (abre a primeira).
const sentenceSearch = z
  .union([z.number(), z.string().regex(/^\d{1,9}$/)])
  .transform((value) => (typeof value === 'number' ? value : Number(value)))
  .pipe(z.number().int().min(1))
  .optional()
  .catch(undefined);

// `?repetir=<N>` ou `?minutos=<X>` do Dominar: número ou texto de dígitos. Se o valor vale (limites e passo) quem decide é o
// domínio (`repeatModeFromSearch`); aqui lixo de outro tipo vira "sem valor".
const repeatValue = z
  .union([z.number(), z.string().regex(/^\d{1,6}$/)])
  .transform((value) => (typeof value === 'number' ? value : Number(value)))
  .optional()
  .catch(undefined);

export const dominateSearch = z.object({ variante: variantSearch, repetir: repeatValue, minutos: repeatValue });

export const unravelSearch = z.object({ variante: variantSearch, frase: sentenceSearch });
