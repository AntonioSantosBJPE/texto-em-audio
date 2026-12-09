import type { Auth } from './create-auth';
import { MIN_PASSWORD_LENGTH } from './options';

export { MIN_PASSWORD_LENGTH };

export class AccountError extends Error {}

// Operações de terminal (`user:create`, `user:reset-password`): usam o contexto interno do Better Auth,
// então o hash é o mesmo do login.
export async function createAccount(
  auth: Auth,
  { email, name, password }: { email: string; name: string; password: string },
) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AccountError(`A senha precisa de pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  const ctx = await auth.$context;
  const normalized = email.trim().toLowerCase();
  if (await ctx.internalAdapter.findUserByEmail(normalized)) {
    throw new AccountError(`Já existe uma conta com o e-mail ${normalized}.`);
  }
  const user = await ctx.internalAdapter.createUser(
    { email: normalized, name, emailVerified: true },
    { method: 'email-password' },
  );
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: await ctx.password.hash(password),
  });
  return normalized;
}

export async function resetPassword(auth: Auth, { email, password }: { email: string; password: string }) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AccountError(`A senha precisa de pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  const ctx = await auth.$context;
  const normalized = email.trim().toLowerCase();
  const found = await ctx.internalAdapter.findUserByEmail(normalized, { includeAccounts: true });
  if (!found) throw new AccountError(`Não existe conta com o e-mail ${normalized}.`);
  const hash = await ctx.password.hash(password);
  if (found.accounts.some((account) => account.providerId === 'credential')) {
    await ctx.internalAdapter.updatePassword(found.user.id, hash);
  } else {
    await ctx.internalAdapter.linkAccount({
      userId: found.user.id,
      providerId: 'credential',
      accountId: found.user.id,
      password: hash,
    });
  }
  // A troca de senha derruba as sessões abertas em qualquer aparelho.
  await ctx.internalAdapter.deleteUserSessions(found.user.id);
  return normalized;
}
