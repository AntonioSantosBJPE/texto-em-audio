import { once } from 'node:events';
import { type AddressInfo, createServer, type Socket } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createS3Storage } from './s3-storage';
import { READ_URL_TTL_SECONDS, READ_WINDOW_SECONDS } from './storage';

const config = {
  endpoint: 'http://localhost:39000',
  region: 'garage',
  bucket: 'b',
  accessKeyId: 'GKtest',
  secretAccessKey: 'segredo',
};
const KEY = 'audio/u/a.mp3';
const at = (iso: string) => new Date(iso);

async function sign(now: Date, key = KEY, contentType = 'audio/mpeg') {
  const read = await createS3Storage(config, () => now).signRead({ key, contentType });
  const params = new URL(read.url).searchParams;
  const amzDate = params.get('X-Amz-Date') ?? '';
  const signedAt = new Date(
    `${amzDate.slice(0, 4)}-${amzDate.slice(4, 6)}-${amzDate.slice(6, 8)}T${amzDate.slice(9, 11)}:${amzDate.slice(11, 13)}:${amzDate.slice(13, 15)}Z`,
  );
  return { ...read, params, signedAt, expires: Number(params.get('X-Amz-Expires')) };
}

describe('C-01: URL de leitura com janela de 6 h', () => {
  const windowStart = at('2026-12-10T06:00:00.000Z');
  const lastInstant = at('2026-12-10T11:59:59.999Z');
  const nextWindow = at('2026-12-10T12:00:00.000Z');

  it('é a mesma em qualquer instante da janela', async () => {
    const first = await sign(windowStart);
    const middle = await sign(at('2026-12-10T09:17:42.500Z'));
    const last = await sign(lastInstant);
    expect(middle.url).toBe(first.url);
    expect(last.url).toBe(first.url);
    expect(first.signedAt).toEqual(windowStart);
  });

  it('muda na virada da janela', async () => {
    const before = await sign(lastInstant);
    const after = await sign(nextWindow);
    expect(after.url).not.toBe(before.url);
    expect(after.signedAt).toEqual(nextWindow);
  });

  it('logo antes da virada ainda tem mais de 6 h de validade, e no começo da janela, 12 h', async () => {
    const before = await sign(lastInstant);
    const remaining = before.signedAt.getTime() + before.expires * 1000 - lastInstant.getTime();
    expect(remaining).toBeGreaterThan(READ_WINDOW_SECONDS * 1000);
    expect(before.expiresAt.getTime() - lastInstant.getTime()).toBe(remaining);
    const start = await sign(windowStart);
    expect(start.expiresAt.getTime() - windowStart.getTime()).toBe(READ_URL_TTL_SECONDS * 1000);
  });

  it('assina o tipo e o cache privado, e é só da chave pedida', async () => {
    const mp3 = await sign(windowStart);
    expect(mp3.params.get('response-content-type')).toBe('audio/mpeg');
    expect(mp3.params.get('response-cache-control')).toMatch(/^private, max-age=\d+$/);
    expect(mp3.url).toContain('/b/audio/u/a.mp3?');
    const m4a = await sign(windowStart, 'audio/u/b.m4a', 'audio/mp4');
    expect(m4a.params.get('response-content-type')).toBe('audio/mp4');
    expect(m4a.url).not.toBe(mp3.url);
  });
});

describe('C-04: storage que não responde falha em tempo limitado', () => {
  it('desiste no prazo em vez de esperar para sempre', async () => {
    const sockets: Socket[] = [];
    // Aceita a conexão e nunca responde.
    const server = createServer((socket) => {
      sockets.push(socket);
      socket.on('error', () => {});
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const { port } = server.address() as AddressInfo;
      const storage = createS3Storage({
        ...config,
        endpoint: `http://127.0.0.1:${port}`,
        timeouts: { connectionTimeout: 200, requestTimeout: 200 },
      });
      await expect(storage.head(KEY)).rejects.toMatchObject({ name: 'TimeoutError' });
    } finally {
      for (const socket of sockets) socket.destroy();
      server.close();
    }
  });
});
