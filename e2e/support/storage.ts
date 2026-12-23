import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { provisionStorage } from '../../scripts/storage-lib';
import { E2E_LANE, E2E_ORIGIN } from './env';

export const E2E_STORAGE = {
  endpoint: 'http://localhost:39000',
  region: 'garage',
  bucket: `e2e${E2E_LANE}`,
  keyName: `texto-em-audio-e2e${E2E_LANE}`,
} as const;

export type E2eStorageConfig = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

// Bucket, chave e CORS próprios do e2e (CORS só para a origem do e2e); o bucket de desenvolvimento nunca é tocado.
// Esvazia o bucket: o banco do e2e é recriado a cada rodada e os arquivos da rodada anterior ficariam sem dono.
export async function prepareE2eStorage(): Promise<E2eStorageConfig> {
  const key = await provisionStorage({ ...E2E_STORAGE, origin: E2E_ORIGIN }, () => undefined);
  const config = { ...E2E_STORAGE, accessKeyId: key.id, secretAccessKey: key.secret };
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: { accessKeyId: key.id, secretAccessKey: key.secret },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  let token: string | undefined;
  do {
    // biome-ignore lint/performance/noAwaitInLoops: paginação em sequência
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: config.bucket, ...(token ? { ContinuationToken: token } : {}) }),
    );
    const objects = (page.Contents ?? []).flatMap((item) => (item.Key ? [{ Key: item.Key }] : []));
    if (objects.length > 0) {
      await client.send(new DeleteObjectsCommand({ Bucket: config.bucket, Delete: { Objects: objects } }));
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return config;
}

// O globalSetup roda em outro processo: as credenciais chegam aos testes pelo ambiente.
export function publishE2eStorage(config: E2eStorageConfig) {
  process.env.E2E_S3_ACCESS_KEY_ID = config.accessKeyId;
  process.env.E2E_S3_SECRET_ACCESS_KEY = config.secretAccessKey;
}

export function e2eStorageConfig(): E2eStorageConfig {
  const accessKeyId = process.env.E2E_S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.E2E_S3_SECRET_ACCESS_KEY;
  if (!accessKeyId || !secretAccessKey) throw new Error('Storage do e2e não preparado (globalSetup).');
  return { ...E2E_STORAGE, accessKeyId, secretAccessKey };
}
