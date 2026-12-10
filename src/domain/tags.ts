export const TAG_MAX_LENGTH = 30;
export const TAGS_MAX = 10;

// Minúsculas, sem `#`, espaço vira hífen, acento fica; só letras, números e hífen.
export function normalizeTag(raw: string): string {
  const cleaned = raw
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-|-$/g, '');
  return Array.from(cleaned).slice(0, TAG_MAX_LENGTH).join('').replace(/-$/, '');
}

// Tag vazia ou repetida não entra, e a 11ª também não.
export function normalizeTags(raws: readonly string[]): string[] {
  const tags: string[] = [];
  for (const raw of raws) {
    const tag = normalizeTag(raw);
    if (tag !== '' && !tags.includes(tag) && tags.length < TAGS_MAX) tags.push(tag);
  }
  return tags;
}
