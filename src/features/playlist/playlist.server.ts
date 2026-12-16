import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { readPlayableTexts } from '@/server/playlist/playable';
import { playableTextsInput } from './schemas';

export const getPlayableTexts = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(playableTextsInput)
  .handler(({ context }) => readPlayableTexts(db, context.userId));
