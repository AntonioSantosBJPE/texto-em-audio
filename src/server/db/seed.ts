import { createAccount } from '../auth/accounts';
import type { Auth } from '../auth/create-auth';

// Seed idempotente: rodar de novo não duplica nada. Hoje só a conta; os textos entram com a 1.2.
export async function seedAccount(auth: Auth, { email, password }: { email: string; password: string }) {
  const ctx = await auth.$context;
  if (await ctx.internalAdapter.findUserByEmail(email.trim().toLowerCase())) return 'existente' as const;
  await createAccount(auth, { email, name: 'Desenvolvimento', password });
  return 'criada' as const;
}
