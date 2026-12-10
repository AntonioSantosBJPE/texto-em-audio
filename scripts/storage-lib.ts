import { execFileSync } from 'node:child_process';
import { PutBucketCorsCommand, S3Client } from '@aws-sdk/client-s3';

export type StorageSetup = {
  bucket: string;
  keyName: string;
  endpoint: string;
  region: string;
  // Só esta origem pode usar o bucket pelo navegador (CORS).
  origin: string;
};

export type StorageKey = { id: string; secret: string; created: boolean };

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

function ensureLayout(log: (text: string) => void) {
  const status = garage('status');
  if (!status.includes('NO ROLE ASSIGNED')) return;
  const nodeId = /^([0-9a-f]{16})\s/m.exec(status)?.[1];
  if (!nodeId) throw new Error(`Não achei o ID do nó no \`garage status\`:\n${status}`);
  garage('layout', 'assign', '-z', 'dc1', '-c', '1G', nodeId);
  garage('layout', 'apply', '--version', '1');
  log('layout do nó aplicado');
}

async function ensureKey(keyName: string): Promise<StorageKey> {
  // Logo depois do layout o Garage ainda responde "Layout not ready".
  for (let attempt = 0; attempt < 20; attempt++) {
    let info = tryGarage('key', 'info', keyName, '--show-secret');
    let created = false;
    if (info === undefined && tryGarage('key', 'create', keyName) !== undefined) {
      info = tryGarage('key', 'info', keyName, '--show-secret');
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

// Idempotente: layout, bucket, chave e CORS do bucket. Só mexe no bucket e na chave que recebe.
export async function provisionStorage(setup: StorageSetup, log: (text: string) => void): Promise<StorageKey> {
  ensureLayout(log);
  if (tryGarage('bucket', 'info', setup.bucket) === undefined) {
    garage('bucket', 'create', setup.bucket);
    log(`bucket ${setup.bucket} criado`);
  }
  const key = await ensureKey(setup.keyName);
  garage('bucket', 'allow', setup.bucket, '--read', '--write', '--owner', '--key', setup.keyName);
  const s3 = new S3Client({
    endpoint: setup.endpoint,
    region: setup.region,
    forcePathStyle: true,
    credentials: { accessKeyId: key.id, secretAccessKey: key.secret },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  await s3.send(
    new PutBucketCorsCommand({
      Bucket: setup.bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: [setup.origin],
            AllowedMethods: ['GET', 'HEAD', 'PUT'],
            AllowedHeaders: ['*'],
            ExposeHeaders: ['ETag', 'Content-Length', 'Content-Range'],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
  log(`CORS do bucket ${setup.bucket} só para ${setup.origin}`);
  return key;
}
