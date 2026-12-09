import { tanstackStartCookies } from 'better-auth/tanstack-start';
import { db } from '../db/client';
import { env } from '../env';
import { createAuth } from './create-auth';

// O plugin de cookies precisa ser o último.
export const auth = createAuth({
  db,
  secret: env.BETTER_AUTH_SECRET,
  appUrl: env.APP_URL,
  secureCookies: process.env.NODE_ENV === 'production',
  plugins: [tanstackStartCookies()],
});
