import type { BetterAuthOptions } from 'better-auth';

const DAY = 60 * 60 * 24;

// Mesma regra dos scripts de conta (accounts.ts).
export const MIN_PASSWORD_LENGTH = 12;

// O app só usa entrar, sair e ler a sessão (/ok e /error são inofensivos). O resto fica fora do ar: menos superfície.
// A comparação é por caminho exato, então rotas com parâmetro (/callback/:id, /reset-password/:token) não cabem aqui;
// elas ficam inertes sem provedor social nem envio de e-mail configurados.
const DISABLED_PATHS = [
  '/sign-in/social',
  '/sign-up/email',
  '/reset-password',
  '/verify-password',
  '/verify-email',
  '/send-verification-email',
  '/change-email',
  '/change-password',
  '/update-session',
  '/update-user',
  '/delete-user',
  '/delete-user/callback',
  '/request-password-reset',
  '/list-sessions',
  '/revoke-session',
  '/revoke-sessions',
  '/revoke-other-sessions',
  '/link-social',
  '/list-accounts',
  '/unlink-account',
  '/refresh-token',
  '/get-access-token',
  '/account-info',
];

// Parte estática da configuração (sem ambiente): é também a que o CLI de esquema (`db:auth-schema`) lê.
export const baseAuthOptions = {
  disabledPaths: DISABLED_PATHS,
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD_LENGTH },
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
