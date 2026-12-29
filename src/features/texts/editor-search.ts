import { z } from 'zod';

// `?passo=2` abre o passo das traduções e `?passo=3` o do áudio; qualquer outro valor é ignorado e abre o passo 1.
export const editorSearch = z.object({
  passo: z
    .union([z.literal(2), z.literal('2'), z.literal(3), z.literal('3')])
    .transform((value): 2 | 3 => (Number(value) === 3 ? 3 : 2))
    .optional()
    .catch(undefined),
  // `?passo=3&modo=marcar`: o modo de marcar, dentro do passo 3. Qualquer outro valor é ignorado.
  modo: z.literal('marcar').optional().catch(undefined),
  // `?variante=<id>`: a variante aberta (o id do servidor; omitido na primeira). Outro valor abre a primeira.
  variante: z.string().min(1).max(100).optional().catch(undefined),
});
