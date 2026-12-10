import { type SQL, sql } from 'drizzle-orm';

// A única definição da normalização da busca: as colunas geradas (`title_search`, `original_search`) e o termo
// digitado passam por ela. Tira acento (NFD sem marcas), caixa, tipo de apóstrofo e aspas, e colapsa espaço.
// Só funções IMMUTABLE (exigência de coluna gerada); por isso nada de `unaccent`. `String.raw` mantém as barras
// que o Postgres precisa ver nas expressões regulares.
const HEAD = 'translate(btrim(regexp_replace(lower(regexp_replace(normalize((';
const TAIL = String.raw`), NFD), '[\u0300-\u036f]', '', 'g')), '\s+', ' ', 'g')), '’‘“”', '''''""')`;

export function normalizeSql(value: SQL): SQL {
  return sql`${sql.raw(HEAD)}${value}${sql.raw(TAIL)}`;
}
