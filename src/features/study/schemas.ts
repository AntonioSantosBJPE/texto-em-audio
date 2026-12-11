import { z } from 'zod';

// Id que não é texto ou passa do limite vira '' e dá "não encontrado" como qualquer outro id sem texto, em vez de um
// erro de validação.
export const studyTextInput = z.strictObject({ id: z.string().max(100).catch('') });

// `?variante=<id>`: qualquer outro valor (vazio, comprido demais, de outro tipo) é ignorado e abre a primeira variante.
const variantSearch = z.string().min(1).max(100).optional().catch(undefined);

export const detailSearch = z.object({ variante: variantSearch });

// `?frase=<número>`: inteiro de 1 em diante, como número ou texto de dígitos. O resto é ignorado (abre a primeira).
const sentenceSearch = z
  .union([z.number(), z.string().regex(/^\d{1,9}$/)])
  .transform((value) => (typeof value === 'number' ? value : Number(value)))
  .pipe(z.number().int().min(1))
  .optional()
  .catch(undefined);

export const unravelSearch = z.object({ variante: variantSearch, frase: sentenceSearch });
