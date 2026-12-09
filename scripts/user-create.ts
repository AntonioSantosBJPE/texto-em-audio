import { AccountError, createAccount } from '../src/server/auth/accounts';
import { fail, openAuth, out, parseArgs, readPassword } from './user-cli';

const args = parseArgs(process.argv.slice(2), ['email', 'name']);
const email = args.email?.trim();
const name = args.name?.trim();
if (!email || !name) fail('Uso: pnpm user:create --email voce@exemplo.com --name "Seu Nome"');
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('E-mail inválido.');

const password = await readPassword('Senha (mín. 12 caracteres): ');
const { auth, close } = await openAuth();
try {
  out(`Conta criada: ${await createAccount(auth, { email, name, password })}`);
} catch (error) {
  if (error instanceof AccountError) fail(error.message);
  throw error;
} finally {
  await close();
}
