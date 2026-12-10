import { z } from 'zod';
import { PLAYABLE_MAX_VARIANTS } from '@/domain/audio';

export const playableAudiosInput = z.strictObject({ variantIds: z.array(z.uuid()).max(PLAYABLE_MAX_VARIANTS) });
