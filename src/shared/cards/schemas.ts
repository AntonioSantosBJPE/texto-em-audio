import { z } from 'zod';

export const cardSentenceInput = z.strictObject({ sentenceId: z.uuid() });
export const removeCardsInput = z.strictObject({ sentenceId: z.uuid(), confirmed: z.boolean().default(false) });
export const cardVariantInput = z.strictObject({ variantId: z.uuid() });
