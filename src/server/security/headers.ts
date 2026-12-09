// Cabeçalhos de segurança do navegador (arquitetura §6, Navegador). HSTS fica no Traefik (1.12).

export type CspInput = {
  nonce: string;
  // Hash (base64 do SHA-256) dos scripts inline estáticos, como o do tema; o resto usa o nonce.
  scriptHashes: string[];
  // Origem do storage (S3/Garage): áudio e envio saem direto para ela.
  storageOrigin: string;
};

export function buildCsp({ nonce, scriptHashes, storageOrigin }: CspInput): string {
  const scripts = ["'self'", `'nonce-${nonce}'`, ...scriptHashes.map((hash) => `'sha256-${hash}'`)];
  return [
    "default-src 'self'",
    `script-src ${scripts.join(' ')}`,
    `media-src 'self' ${storageOrigin}`,
    `connect-src 'self' ${storageOrigin}`,
    "img-src 'self' data:",
    "style-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export function securityHeaders(input: CspInput): Record<string, string> {
  return {
    'Content-Security-Policy': buildCsp(input),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
}

export async function sha256Base64(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

// Um nonce novo por requisição: 128 bits aleatórios.
export function newNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}
