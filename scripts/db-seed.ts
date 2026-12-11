import { seedAccount } from '../src/server/db/seed';
import { seedTexts } from '../src/server/db/seed-texts';
import { createS3Storage } from '../src/server/storage/s3-storage';
import { fail, openAuth, out } from './user-cli';

if (process.env.NODE_ENV === 'production') fail('db:seed não roda em produção.');

const { auth, db, env, close } = await openAuth();
try {
  const { SEED_USER_EMAIL: email, SEED_USER_PASSWORD: password } = env;
  if (!email || !password) fail('Defina SEED_USER_EMAIL e SEED_USER_PASSWORD no .env (veja .env.example).');
  out(`Conta de desenvolvimento ${email}: ${await seedAccount(auth, { email, password })}`);
  const found = await (await auth.$context).internalAdapter.findUserByEmail(email.trim().toLowerCase());
  if (!found) fail('A conta de desenvolvimento não foi encontrada.');
  const storage = createS3Storage({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  });
  const { created, existing, audios, marked } = await seedTexts(db, found.user.id, { storage, dir: 'seed/audio' });
  out(
    `Textos de exemplo: ${created} criados, ${existing} já existiam; áudios enviados: ${audios}; variantes marcadas: ${marked}`,
  );
} finally {
  await close();
}
