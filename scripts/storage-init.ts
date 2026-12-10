import { existsSync } from 'node:fs';
import { provisionStorage } from './storage-lib';

if (existsSync('.env')) process.loadEnvFile('.env');

const KEY_NAME = 'texto-em-audio';
const out = (text: string) => process.stdout.write(`${text}\n`);

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name}: faltando (veja .env.example)`);
  return value;
}

const key = await provisionStorage(
  {
    bucket: required('S3_BUCKET'),
    keyName: KEY_NAME,
    endpoint: required('S3_ENDPOINT'),
    region: required('S3_REGION'),
    origin: new URL(required('APP_URL')).origin,
  },
  out,
);

if (key.created || process.env.S3_ACCESS_KEY_ID !== key.id || process.env.S3_SECRET_ACCESS_KEY !== key.secret) {
  out('\nColoque no .env:');
  out(`S3_ACCESS_KEY_ID=${key.id}`);
  out(`S3_SECRET_ACCESS_KEY=${key.secret}`);
} else {
  out('credenciais do .env conferem com a chave do Garage');
}
