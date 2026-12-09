import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { newId } from '@/shared/lib/id';
import { db } from '../db/client';
import * as schema from '../db/schema';
import { baseAuthOptions } from './options';

export const auth = betterAuth({
  ...baseAuthOptions,
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  // O id é sempre do app (UUID v7); o banco não tem default.
  advanced: { database: { generateId: () => newId() } },
});
