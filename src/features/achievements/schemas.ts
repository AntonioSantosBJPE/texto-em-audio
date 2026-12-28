import { z } from 'zod';
import { ACHIEVEMENT_KEYS } from '@/domain/achievements';

export const syncInput = z.strictObject({});

export const claimInput = z.strictObject({
  keys: z.array(z.enum(ACHIEVEMENT_KEYS)).min(1).max(ACHIEVEMENT_KEYS.length),
});
