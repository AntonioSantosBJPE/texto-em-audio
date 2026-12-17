import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { db } from '@/server/db/client';
import { readToday } from '@/server/today/today';
import { todayInput } from './schemas';

export const getToday = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(todayInput)
  .handler(({ context }) => readToday(db, context.userId));
