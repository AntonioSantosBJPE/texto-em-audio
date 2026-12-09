import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { PutBucketCorsCommand, S3Client } from '@aws-sdk/client-s3';

if (existsSync('.env')) process.loadEnvFile('.env');

const KEY_NAME = 'texto-em-audio';
const out = (text: string) => process.stdout.write(`${text}\n`);

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name}: faltando (veja .env.example)`);
  return value;
}

function garage(...args: string[]): string {
  return execFileSync('docker', ['compose', 'exec', '-T', 'garage', '/garage', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function tryGarage(...args: string[]): string | undefined {
  try {
    return garage(...args);
  } catch {
    return undefined;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ensureLayout() {
  const status = garage('status');
  if (!status.includes('NO ROLE ASSIGNED')) return;
  const nodeId = /^([0-9a-f]{16})\s/m.exec(status)?.[1];
  if (!nodeId) throw new Error(`Não achei o ID do nó no \`garage status\`:\n${status}`);
  garage('layout', 'assign', '-z', 'dc1', '-c', '1G', nodeId);
  garage('layout', 'apply', '--version', '1');
  out('layout do nó aplicado');
}

async function ensureKey(): Promise<{ id: string; secret: string; created: boolean }> {
  // Logo depois do layout o Garage ainda responde "Layout not ready".
  for (let attempt = 0; attempt < 20; attempt++) {
    let info = tryGarage('key', 'info', KEY_NAME, '--show-secret');
    let created = false;
    if (info === undefined && tryGarage('key', 'create', KEY_NAME) !== undefined) {
      info = tryGarage('key', 'info', KEY_NAME, '--show-secret');
      created = true;
    }
    const id = info && /Key ID:\s+(\S+)/.exec(info)?.[1];
    const secret = info && /Secret key:\s+(\S+)/.exec(info)?.[1];
    if (id && secret) return { id, secret, created };
    // biome-ignore lint/performance/noAwaitInLoops: tentativas em sequência
    await sleep(500);
  }
  throw new Error('Garage não ficou pronto a tempo (layout). Veja `docker compose logs garage`.');
}

const bucket = required('S3_BUCKET');
const appUrl = new URL(required('APP_URL')).origin;

await ensureLayout();
if (tryGarage('bucket', 'info', bucket) === undefined) {
  garage('bucket', 'create', bucket);
  out(`bucket ${bucket} criado`);
}
const key = await ensureKey();
garage('bucket', 'allow', bucket, '--read', '--write', '--owner', '--key', KEY_NAME);

const s3 = new S3Client({
  endpoint: required('S3_ENDPOINT'),
  region: required('S3_REGION'),
  forcePathStyle: true,
  credentials: { accessKeyId: key.id, secretAccessKey: key.secret },
});
await s3.send(
  new PutBucketCorsCommand({
    Bucket: bucket,
    CORSConfiguration: {
      CORSRules: [
        {
          AllowedOrigins: [appUrl],
          AllowedMethods: ['GET', 'HEAD', 'PUT'],
          AllowedHeaders: ['*'],
          ExposeHeaders: ['ETag', 'Content-Length', 'Content-Range'],
          MaxAgeSeconds: 3600,
        },
      ],
    },
  }),
);
out(`CORS do bucket só para ${appUrl}`);

if (key.created || process.env.S3_ACCESS_KEY_ID !== key.id || process.env.S3_SECRET_ACCESS_KEY !== key.secret) {
  out('\nColoque no .env:');
  out(`S3_ACCESS_KEY_ID=${key.id}`);
  out(`S3_SECRET_ACCESS_KEY=${key.secret}`);
} else {
  out('credenciais do .env conferem com a chave do Garage');
}
