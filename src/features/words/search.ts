import { isLanguage, type Language } from '@/domain/settings';
import { asSearchTerm, asText } from '@/domain/text-list';
import type { WordStatus } from '@/domain/words/count';

// A URL da tela Palavras (spec 2.2, D24). Vai no pacote de toda tela, como a busca das outras rotas: só o esquema.

export const WORD_ORDERS = ['frequency', 'recent', 'alphabetical'] as const;
export type WordOrder = (typeof WORD_ORDERS)[number];

export const PAGE_SIZE = 100;
export const QUERY_MAX = 100;

export type WordFilters = {
  // `null`: o idioma padrão de Ajustes (quem decide é o servidor).
  language: Language | null;
  query: string;
  status: WordStatus | null;
  tag: string | null;
  order: WordOrder;
  // Quantas linhas mostrar: de 100 em 100.
  shown: number;
};

export const NO_WORD_FILTERS: Omit<WordFilters, 'language'> = {
  query: '',
  status: null,
  tag: null,
  order: 'frequency',
  shown: PAGE_SIZE,
};

const STATUS_PARAMS: Record<WordStatus, string> = {
  new: 'novas',
  learning: 'aprendendo',
  known: 'conhecidas',
  ignored: 'ignoradas',
};
const ORDER_PARAMS: Record<Exclude<WordOrder, 'frequency'>, string> = { recent: 'recentes', alphabetical: 'az' };

export type WordSearchParams = {
  idioma?: Language;
  q?: string;
  status?: string;
  tag?: string;
  ordem?: string;
  mostrar?: number;
};

// Valor inválido é ignorado, sem erro.
export function parseWordSearch(raw: Record<string, unknown>): WordFilters {
  const language = asText(raw.idioma);
  const status = asText(raw.status);
  const order = asText(raw.ordem);
  const shown = Number(asText(raw.mostrar));
  return {
    language: isLanguage(language) ? language : null,
    query: asSearchTerm(raw.q).slice(0, QUERY_MAX),
    status: (Object.keys(STATUS_PARAMS) as WordStatus[]).find((key) => STATUS_PARAMS[key] === status) ?? null,
    tag: asSearchTerm(raw.tag) || null,
    order: WORD_ORDERS.find((key) => key !== 'frequency' && ORDER_PARAMS[key] === order) ?? 'frequency',
    shown: Number.isInteger(shown) && shown > PAGE_SIZE ? Math.ceil(shown / PAGE_SIZE) * PAGE_SIZE : PAGE_SIZE,
  };
}

// Só o que difere do padrão entra na URL.
export function wordSearchParams(filters: WordFilters): WordSearchParams {
  const params: WordSearchParams = {};
  if (filters.language !== null) params.idioma = filters.language;
  if (filters.query !== '') params.q = filters.query;
  if (filters.status !== null) params.status = STATUS_PARAMS[filters.status];
  if (filters.tag !== null) params.tag = filters.tag;
  if (filters.order !== 'frequency') params.ordem = ORDER_PARAMS[filters.order];
  if (filters.shown > PAGE_SIZE) params.mostrar = filters.shown;
  return params;
}
