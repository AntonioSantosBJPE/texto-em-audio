const FALLBACK = '/';

// Só caminho interno: começa com `/`, não com `//` nem `/\` (o navegador os lê como outro host),
// sem caracteres de controle (tab e quebra de linha são removidos pelo navegador e viram `//`).
export function safeRedirect(value: string | null | undefined): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return FALLBACK;
  if (value.startsWith('//') || value.startsWith('/\\')) return FALLBACK;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: é justamente o que se quer barrar
  if (/[\u0000-\u001f\u007f]/.test(value)) return FALLBACK;
  const parsed = new URL(value, 'http://interno.invalid');
  return parsed.origin === 'http://interno.invalid' ? value : FALLBACK;
}
