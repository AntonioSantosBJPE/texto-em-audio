import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SYSTEM_THEME_SCRIPT } from '@/shared/lib/theme';
import { buildCsp, newNonce, securityHeaders, sha256Base64 } from './headers';

const input = { nonce: 'abc123', scriptHashes: ['HASH='], storageOrigin: 'http://localhost:39000' };

function directive(csp: string, name: string): string[] {
  const found = csp.split('; ').find((part) => part.startsWith(`${name} `));
  return found?.split(' ').slice(1) ?? [];
}

describe('buildCsp', () => {
  const csp = buildCsp(input);

  it('img-src permite o favicon do próprio app (/favicon.svg)', () => {
    expect(directive(csp, 'img-src')).toContain("'self'");
  });

  it('script-src: só o app, o nonce da requisição e o hash do tema; nunca unsafe-inline', () => {
    expect(directive(csp, 'script-src')).toEqual(["'self'", "'nonce-abc123'", "'sha256-HASH='"]);
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
  });

  it('áudio e envio só para o app e para a origem do storage', () => {
    expect(directive(csp, 'media-src')).toEqual(["'self'", 'http://localhost:39000']);
    expect(directive(csp, 'connect-src')).toEqual(["'self'", 'http://localhost:39000']);
  });

  it('o resto fica fechado ao próprio app', () => {
    expect(directive(csp, 'default-src')).toEqual(["'self'"]);
    expect(directive(csp, 'style-src')).toEqual(["'self'"]);
    expect(directive(csp, 'img-src')).toEqual(["'self'", 'data:']);
    expect(directive(csp, 'frame-ancestors')).toEqual(["'none'"]);
    expect(directive(csp, 'base-uri')).toEqual(["'self'"]);
    expect(directive(csp, 'form-action')).toEqual(["'self'"]);
  });
});

describe('securityHeaders', () => {
  it('traz CSP, nosniff e Referrer-Policy', () => {
    expect(securityHeaders(input)).toEqual({
      'Content-Security-Policy': buildCsp(input),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
  });
});

describe('sha256Base64', () => {
  it('bate com o hash que o navegador calcula do script de tema', async () => {
    expect(await sha256Base64(SYSTEM_THEME_SCRIPT)).toBe(
      createHash('sha256').update(SYSTEM_THEME_SCRIPT).digest('base64'),
    );
  });

  it('muda quando o script muda', async () => {
    expect(await sha256Base64(`${SYSTEM_THEME_SCRIPT};`)).not.toBe(await sha256Base64(SYSTEM_THEME_SCRIPT));
  });
});

describe('newNonce', () => {
  it('é novo a cada chamada e tem 128 bits', () => {
    const a = newNonce();
    expect(a).not.toBe(newNonce());
    expect(atob(a)).toHaveLength(16);
  });
});
