import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { ProgressData } from '@/domain/progress/contract';
import { authed } from '@/server/auth/middleware';

// Provisório até a T02, que troca este arquivo pelo que chama `readProgress`.
export const getProgress = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(z.strictObject({ tag: z.string().optional() }))
  .handler((): Promise<ProgressData> => Promise.reject(new Error('getProgress ainda não implementado')));
