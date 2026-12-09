import type { BetterAuthOptions } from 'better-auth';

const DAY = 60 * 60 * 24;

// Parte estática da configuração (sem ambiente): é também a que o CLI de esquema (`db:auth-schema`) lê.
export const baseAuthOptions = {
  emailAndPassword: { enabled: true, disableSignUp: true },
  session: { expiresIn: 30 * DAY, updateAge: DAY },
  advanced: { defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' } },
  rateLimit: {
    enabled: true,
    storage: 'memory',
    window: 60,
    max: 100,
    // Só a tentativa de login é estrita; o resto segue o limite geral.
    customRules: { '/sign-in/email': { window: 300, max: 5 } },
  },
} satisfies BetterAuthOptions;
