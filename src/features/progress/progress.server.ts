import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { readProgress } from '@/server/progress/progress';
import { progressInput } from './schemas';

export const getProgress = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(progressInput)
  .handler(({ context, data }) => readProgress(db, context.userId, data));
