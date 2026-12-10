import { seedAccount } from '../src/server/db/seed';
import { seedTexts } from '../src/server/db/seed-texts';
import { fail, openAuth, out } from './user-cli';

if (process.env.NODE_ENV === 'production') fail('db:seed não roda em produção.');

const { auth, db, env, close } = await openAuth();
try {
  const { SEED_USER_EMAIL: email, SEED_USER_PASSWORD: password } = env;
  if (!email || !password) fail('Defina SEED_USER_EMAIL e SEED_USER_PASSWORD no .env (veja .env.example).');
  out(`Conta de desenvolvimento ${email}: ${await seedAccount(auth, { email, password })}`);
  const found = await (await auth.$context).internalAdapter.findUserByEmail(email.trim().toLowerCase());
  if (!found) fail('A conta de desenvolvimento não foi encontrada.');
  const { created, existing } = await seedTexts(db, found.user.id);
  out(`Textos de exemplo: ${created} criados, ${existing} já existiam`);
} finally {
  await close();
}
