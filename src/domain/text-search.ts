export const SEARCH_MAX = 100;
// Maior valor de uma coluna integer: número maior que isso não existe como texto de ninguém.
export const INT4_MAX = 2_147_483_647;

export type SearchTerm =
  // Nada a buscar.
  | { kind: 'empty' }
  // "#12": só o texto de número 12. `number` é null quando não cabe num inteiro (então nada é achado).
  | { kind: 'number'; number: number | null }
  // Trecho no título ou numa frase. Com só dígitos ("12"), também o texto de número 12.
  | { kind: 'text'; text: string; number: number | null };

const toNumber = (digits: string): number | null => {
  const value = Number(digits);
  return Number.isSafeInteger(value) && value <= INT4_MAX ? value : null;
};

// Corta no limite sem deixar meio caractere (par substituto) para trás.
export function clampSearch(raw: string): string {
  const cut = raw.slice(0, SEARCH_MAX);
  return /[\uD800-\uDBFF]$/.test(cut) && raw.length > SEARCH_MAX ? cut.slice(0, -1) : cut;
}

// Sem nada para buscar depois da normalização do banco: só espaço ou só marcas de acento soltas (o Postgres as tira e
// sobraria um padrão que casa com tudo).
export function isBlankSearch(raw: string): boolean {
  return (
    raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim() === ''
  );
}

// Acentos, maiúsculas e apóstrofos são tratados no Postgres (mesma expressão das colunas geradas); aqui só a regra
// do número e o espaço sobrando.
export function parseSearchTerm(raw: string): SearchTerm {
  const text = clampSearch(raw).replace(/\s+/g, ' ').trim();
  if (isBlankSearch(text)) return { kind: 'empty' };
  const hash = /^#(\d+)$/.exec(text);
  if (hash?.[1] !== undefined) return { kind: 'number', number: toNumber(hash[1]) };
  return { kind: 'text', text, number: /^\d+$/.test(text) ? toNumber(text) : null };
}
