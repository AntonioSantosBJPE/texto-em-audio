import type { BetterAuthOptions } from 'better-auth';

// A 0.7 completa esta configuração (sessão, cookies, segredo) sem recriar tabela.
export const baseAuthOptions = {
  emailAndPassword: { enabled: true, disableSignUp: true },
} satisfies BetterAuthOptions;
