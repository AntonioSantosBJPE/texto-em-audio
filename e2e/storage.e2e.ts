import { Client } from 'pg';
import { createS3Storage } from '../src/server/storage/s3-storage';
import { E2E_DB_NAME, E2E_ORIGIN, testDatabaseUrl, withDatabase } from './support/env';
import { expect, test } from './support/fixtures';
import { e2eStorageConfig } from './support/storage';

// C-02: o Garage de verdade confere o que a URL assinou. A tela do passo 3 usa a mesma URL pelo navegador.
const BODY = Buffer.alloc(1000, 7);
const KEY = () => `audio/e2e-storage/${crypto.randomUUID()}.mp3`;

function storage() {
  return createS3Storage(e2eStorageConfig());
}

async function signed(key: string, expiresInSeconds?: number) {
  return storage().signUpload({
    key,
    contentType: 'audio/mpeg',
    sizeBytes: BODY.length,
    ...(expiresInSeconds === undefined ? {} : { expiresInSeconds }),
  });
}

test('o envio assinado grava e o storage informa tamanho e tipo', async ({ request }) => {
  const key = KEY();
  const upload = await signed(key);
  const response = await request.put(upload.url, { data: BODY, headers: upload.headers });
  expect(response.status()).toBe(200);
  expect(await storage().head(key)).toEqual({ sizeBytes: 1000, contentType: 'audio/mpeg' });
  await storage().delete(key);
  expect(await storage().head(key)).toBeNull();
});

test('tamanho diferente do assinado é recusado e nada é gravado', async ({ request }) => {
  const key = KEY();
  const upload = await signed(key);
  const sizes = [BODY.length - 1, BODY.length + 1];
  const statuses = await Promise.all(
    sizes.map(async (size) =>
      (await request.put(upload.url, { data: Buffer.alloc(size, 7), headers: upload.headers })).status(),
    ),
  );
  expect(statuses).toEqual([403, 403]);
  expect(await storage().head(key)).toBeNull();
});

test('tipo diferente do assinado, ou ausente, é recusado', async ({ request }) => {
  const key = KEY();
  const upload = await signed(key);
  const wrong = await request.put(upload.url, { data: BODY, headers: { 'Content-Type': 'audio/mp4' } });
  expect(wrong.status()).toBe(403);
  const missing = await request.put(upload.url, { data: BODY });
  expect(missing.status()).toBe(403);
  expect(await storage().head(key)).toBeNull();
});

test('URL vencida é recusada', async ({ request }) => {
  const key = KEY();
  const upload = await signed(key, 1);
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const response = await request.put(upload.url, { data: BODY, headers: upload.headers });
  expect(response.status()).toBe(400);
  expect(await response.text()).toContain('Date is too old');
  expect(await storage().head(key)).toBeNull();
});

test('leitura sem assinatura é recusada, mesmo com o arquivo lá', async ({ request }) => {
  const key = KEY();
  const upload = await signed(key);
  await request.put(upload.url, { data: BODY, headers: upload.headers });
  const config = e2eStorageConfig();
  const response = await request.get(`${config.endpoint}/${config.bucket}/${key}`);
  expect(response.status()).toBe(403);
  await storage().delete(key);
});

test('o navegador envia da origem do app: o CORS do bucket deixa o PUT passar e barra outra origem', async ({
  page,
}) => {
  const key = KEY();
  const upload = await signed(key);
  await page.goto('/login');
  expect(new URL(page.url()).origin).toBe(E2E_ORIGIN);
  const send = (url: string, headers: Record<string, string>) =>
    page.evaluate(
      async ({ url, headers }) => {
        try {
          const response = await fetch(url, { method: 'PUT', body: new Uint8Array(1000).fill(7), headers });
          return response.status;
        } catch {
          return 'bloqueado';
        }
      },
      { url, headers },
    );
  expect(await send(upload.url, upload.headers)).toBe(200);
  expect(await storage().head(key)).toEqual({ sizeBytes: 1000, contentType: 'audio/mpeg' });
  await storage().delete(key);

  // Outra origem: o preflight dela é recusado.
  const other = await page.request.fetch(upload.url, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:9999',
      'Access-Control-Request-Method': 'PUT',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  expect(other.status()).toBe(403);
});

test('o seed enviou os áudios de exemplo ao Garage, com o tamanho registrado', async () => {
  const client = new Client({ connectionString: withDatabase(testDatabaseUrl(), E2E_DB_NAME) });
  await client.connect();
  let rows: { storage_key: string; size_bytes: number; mime_type: string }[];
  try {
    rows = (
      await client.query(
        "select storage_key, size_bytes, mime_type from audio_file where status = 'ready' and file_name like 'exemplo-%'",
      )
    ).rows;
  } finally {
    await client.end();
  }
  expect(rows.length).toBeGreaterThanOrEqual(3);
  const heads = await Promise.all(rows.map((row) => storage().head(row.storage_key)));
  expect(heads).toEqual(rows.map((row) => ({ sizeBytes: row.size_bytes, contentType: row.mime_type })));
});
