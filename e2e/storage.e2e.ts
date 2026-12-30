import { readFileSync } from 'node:fs';
import { createS3Storage } from '../src/server/storage/s3-storage';
import { E2E_ORIGIN } from './support/env';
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

// Assina como se o relógio deste processo estivesse `ms` atrasado, sem esperar o prazo passar de verdade.
async function signedAgo(ms: number, key: string, expiresInSeconds: number) {
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(value: number | string = RealDate.now() - ms) {
      super(value);
    }
  } as DateConstructor;
  try {
    return await signed(key, expiresInSeconds);
  } finally {
    globalThis.Date = RealDate;
  }
}

test('URL vencida é recusada, e a mesma assinatura dentro do prazo passa', async ({ request }) => {
  const key = KEY();
  const inTime = await signed(key, 60);
  expect((await request.put(inTime.url, { data: BODY, headers: inTime.headers })).status()).toBe(200);
  await storage().delete(key);

  const upload = await signedAgo(120_000, key, 60);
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

// C-02: a URL de leitura assinada, com a data da janela, é aceita pelo Garage de verdade.
test.describe('URL de leitura', () => {
  const HOUR = 60 * 60 * 1000;
  const FILE = Buffer.from(Array.from({ length: 1000 }, (_, index) => index % 251));

  test('toca inteira e por trechos (Range), com tipo e cache assinados', async ({ request }) => {
    const key = KEY();
    const upload = await signed(key);
    await request.put(upload.url, { data: FILE, headers: upload.headers });
    const { url } = await storage().signRead({ key, contentType: 'audio/mpeg' });

    const whole = await request.get(url);
    expect(whole.status()).toBe(200);
    expect(Buffer.from(await whole.body()).equals(FILE)).toBe(true);
    expect(whole.headers()['content-type']).toBe('audio/mpeg');
    expect(whole.headers()['cache-control']).toBe('private, max-age=21600');
    expect(whole.headers()['accept-ranges']).toBe('bytes');

    const part = await request.get(url, { headers: { Range: 'bytes=100-199' } });
    expect(part.status()).toBe(206);
    expect(part.headers()['content-range']).toBe('bytes 100-199/1000');
    expect(Buffer.from(await part.body()).equals(FILE.subarray(100, 200))).toBe(true);
    await storage().delete(key);
  });

  test('o navegador toca um MP3 de verdade pela URL e anda no tempo', async ({ page, request }) => {
    const key = KEY();
    const file = readFileSync(new URL('../seed/audio/exemplo-1.mp3', import.meta.url));
    const upload = await storage().signUpload({ key, contentType: 'audio/mpeg', sizeBytes: file.length });
    await request.put(upload.url, { data: file, headers: upload.headers });
    const { url } = await storage().signRead({ key, contentType: 'audio/mpeg' });
    await page.goto('/login');
    const played = await page.evaluate(async (src) => {
      const audio = new Audio(src);
      audio.muted = true;
      await audio.play();
      await new Promise((resolve) => setTimeout(resolve, 700));
      return { duration: audio.duration, time: audio.currentTime, error: audio.error?.code ?? null };
    }, url);
    expect(played.error).toBeNull();
    expect(played.duration).toBeGreaterThan(1);
    expect(played.time).toBeGreaterThan(0.2);
    await storage().delete(key);
  });

  test('a mesma URL sai nas duas chamadas e trocar o tipo assinado é recusado', async ({ request }) => {
    const key = KEY();
    const upload = await signed(key);
    await request.put(upload.url, { data: BODY, headers: upload.headers });
    const first = await storage().signRead({ key, contentType: 'audio/mpeg' });
    const second = await storage().signRead({ key, contentType: 'audio/mpeg' });
    expect(second.url).toBe(first.url);
    const tampered = new URL(first.url);
    tampered.searchParams.set('response-content-type', 'text/html');
    expect((await request.get(tampered.toString())).status()).toBe(403);
    await storage().delete(key);
  });

  test('a URL vencida é recusada, e a de uma janela anterior ainda dentro das 12 h vale', async ({ request }) => {
    const key = KEY();
    const upload = await signed(key);
    await request.put(upload.url, { data: BODY, headers: upload.headers });
    const config = e2eStorageConfig();
    const ago = (ms: number) => createS3Storage(config, () => new Date(Date.now() - ms));
    // Janela que começou há 19 h a 25 h: com 12 h de validade, já venceu.
    const old = await ago(19 * HOUR).signRead({ key, contentType: 'audio/mpeg' });
    expect(old.expiresAt.getTime()).toBeLessThan(Date.now());
    const expired = await request.get(old.url);
    expect(expired.status()).toBe(400);
    expect(await expired.text()).toContain('Date is too old');
    // Janela que começou há 5 h a 11 h: ainda vale.
    const recent = await ago(5 * HOUR).signRead({ key, contentType: 'audio/mpeg' });
    expect(recent.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect((await request.get(recent.url)).status()).toBe(200);
    await storage().delete(key);
  });
});
