import { AccountError, resetPassword } from '../src/server/auth/accounts';
import { fail, openAuth, out, parseArgs, readPassword } from './user-cli';

const args = parseArgs(process.argv.slice(2), ['email']);
const email = args.email?.trim();
if (!email) fail('Uso: pnpm user:reset-password --email voce@exemplo.com');

const password = await readPassword('Nova senha (mín. 12 caracteres): ');
const { auth, close } = await openAuth();
try {
  out(`Senha alterada e sessões encerradas: ${await resetPassword(auth, { email, password })}`);
} catch (error) {
  if (error instanceof AccountError) fail(error.message);
  throw error;
} finally {
  await close();
}
