import { createServerFn } from '@tanstack/react-start';
import { checkAchievements, markAchievementsSeen } from '@/server/achievements/achievements';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { claimInput, syncInput } from './schemas';

// `POST`: conferir grava o que falta, então não se esconde num GET nem na leitura da Hoje.
export const syncAchievements = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(syncInput)
  .handler(({ context }) => checkAchievements(db, context.userId));

export const claimAchievements = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(claimInput)
  .handler(({ context, data }) => markAchievementsSeen(db, context.userId, data.keys));
