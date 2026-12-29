import { z } from 'zod';

export const reviewDeckInput = z.strictObject({});

export const recordReviewInput = z.strictObject({
  id: z.uuid(),
  userId: z.string().min(1).max(100),
  cardId: z.uuid(),
  textId: z.uuid(),
  kind: z.enum(['listening', 'reading']),
  rating: z.literal([1, 2, 3, 4]),
  round: z.int().min(0).max(1_000_000),
  reviewedAt: z.iso.datetime(),
  previousReviewAt: z.iso.datetime().nullable(),
});

// Os textos marcados no estudo livre, por número (spec 2.1c, D5).
export const freeDeckInput = z.strictObject({ numbers: z.array(z.int().min(1).max(2_147_483_647)).min(1).max(500) });

// O filtro do treino das frases difíceis (spec 4.4, D14); sem nenhum dos dois é "Todos".
export const hardTrainingInput = z.strictObject({
  tag: z.string().min(1).max(100).optional(),
  numbers: freeDeckInput.shape.numbers.optional(),
});

export const recordFreeReviewInput = recordReviewInput
  .omit({ round: true, previousReviewAt: true })
  .extend({ rating: z.literal([1, 3]) });

// O desfazer (spec 4.5) leva a resposta inteira: se ela ainda não chegou, o servidor a grava já desfeita.
export const undoReviewInput = recordReviewInput
  .omit({ previousReviewAt: true })
  .extend({ round: recordReviewInput.shape.round.nullable() });
