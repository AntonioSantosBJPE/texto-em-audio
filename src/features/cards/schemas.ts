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
