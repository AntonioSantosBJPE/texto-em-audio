import { createServerFn } from '@tanstack/react-start';
import { readPlayableAudios } from '@/server/audio/playback';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { storage } from '@/server/storage';
import { playableAudiosInput } from './schemas';

// O motor de `shared/audio` recebe esta função por fora (ele não conhece o servidor).
export const getPlayableAudios = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(playableAudiosInput)
  .handler(({ context, data }) => readPlayableAudios(db, storage, context.userId, data.variantIds));
