import { createAccount } from '../auth/accounts';
import type { Auth } from '../auth/create-auth';

// Seed idempotente: rodar de novo não duplica nada. A conta fica aqui; os textos em seed-texts.ts.
export async function seedAccount(auth: Auth, { email, password }: { email: string; password: string }) {
  const ctx = await auth.$context;
  if (await ctx.internalAdapter.findUserByEmail(email.trim().toLowerCase())) return 'existente' as const;
  await createAccount(auth, { email, name: 'Desenvolvimento', password });
  return 'criada' as const;
}
