import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/env', () => ({ env: { S3_ENDPOINT: 'http://storage.test:3900/bucket' } }));

const { browserHeaders } = await import('./request-middleware.server');

type Result = { response: Response };
type Server = (options: { next: (options?: { context?: { nonce: string } }) => Promise<Result> }) => Promise<Result>;
const server = browserHeaders.options.server as unknown as Server;

function run(response: Response) {
  const seen: { nonce?: string } = {};
  const next = async (options?: { context?: { nonce: string } }) => {
    if (options?.context?.nonce) seen.nonce = options.context.nonce;
    return { response };
  };
  return { done: server({ next }), seen };
}

afterEach(() => vi.unstubAllEnvs());

describe('browserHeaders', () => {
  it('fora do dev, a resposta HTML sai com CSP (nonce da requisição e origem do storage), nosniff e Referrer-Policy', async () => {
    vi.stubEnv('DEV', false);
    const { done, seen } = run(
      new Response('<html></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } }),
    );
    const { response } = await done;
    const csp = response.headers.get('content-security-policy') ?? '';
    expect(seen.nonce).toBeTruthy();
    expect(csp).toContain(`'nonce-${seen.nonce}'`);
    expect(csp).toContain("media-src 'self' http://storage.test:3900;");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });

  it('cada requisição ganha um nonce novo', async () => {
    vi.stubEnv('DEV', false);
    const html = () => new Response('', { headers: { 'content-type': 'text/html' } });
    const a = run(html());
    const b = run(html());
    await Promise.all([a.done, b.done]);
    expect(a.seen.nonce).not.toBe(b.seen.nonce);
  });

  it('resposta que não é HTML fica como veio', async () => {
    vi.stubEnv('DEV', false);
    const { response } = await run(new Response('{}', { headers: { 'content-type': 'application/json' } })).done;
    expect(response.headers.get('content-security-policy')).toBeNull();
  });

  it('no dev não mexe nas respostas (o Vite injeta scripts próprios)', async () => {
    vi.stubEnv('DEV', true);
    const { response } = await run(new Response('', { headers: { 'content-type': 'text/html' } })).done;
    expect(response.headers.get('content-security-policy')).toBeNull();
  });
});
