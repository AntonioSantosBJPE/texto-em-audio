import { clampSearch, isBlankSearch } from './text-search';
import { PHASES, type Phase, type TextSummary } from './texts';

export const TEXT_ORDERS = ['recent', 'studied', 'number', 'title'] as const;
export type TextOrder = (typeof TEXT_ORDERS)[number];
export const DEFAULT_ORDER: TextOrder = 'recent';

export type ListFilters = { search: string; phase: Phase | null; tags: string[]; order: TextOrder };
export const NO_FILTERS: ListFilters = { search: '', phase: null, tags: [], order: DEFAULT_ORDER };

// Valores da URL em português.
export const PHASE_PARAMS: Record<Phase, string> = {
  new: 'novo',
  unraveling: 'desvendando',
  practicing: 'praticando',
  mastering: 'dominando',
  done: 'concluido',
};
const ORDER_PARAMS: Record<Exclude<TextOrder, 'recent'>, string> = {
  studied: 'estudados',
  number: 'numero',
  title: 'titulo',
};

export type ListSearchParams = { busca?: string; fase?: string; tags?: string; ordem?: string };

// O roteador lê "?busca=12" como número; aqui volta a ser texto. Zeros à esquerda ("012") só sobrevivem se o
// valor chegou como texto: quem escreve a URL precisa mantê-lo assim.
export function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}

// O termo da busca escrito à mão: "true" e "null" o roteador lê como booleano e nulo, mas são texto. Número reescrito
// pelo leitor ("1e3" vira 1000) fica como chegou.
export function asSearchTerm(value: unknown): string {
  if (typeof value === 'boolean' || value === null) return String(value);
  return asText(value);
}

// Lista separada por vírgula da URL: sem vazios nem repetidos, na ordem em que veio.
export function parseNameList(value: string): string[] {
  return value
    .split(',')
    .map((name) => name.trim())
    .filter((name, index, all) => name !== '' && all.indexOf(name) === index);
}

// Números de texto da URL (`textos=1,14`): o que não for inteiro positivo sai.
export function parseNumberList(value: string): number[] {
  // Sem repetidos: `parseNameList` já os tira, e sem zero à esquerda texto diferente é número diferente.
  return parseNameList(value)
    .filter((item) => /^[1-9]\d{0,8}$/.test(item))
    .map(Number);
}

// Valor inválido é ignorado, sem erro.
export function parseListSearch(raw: Record<string, unknown>): ListFilters {
  const phaseParam = asText(raw.fase);
  const phase = PHASES.find((candidate) => PHASE_PARAMS[candidate] === phaseParam) ?? null;
  const orderParam = asText(raw.ordem);
  const order = TEXT_ORDERS.find((candidate) => candidate !== 'recent' && ORDER_PARAMS[candidate] === orderParam);
  const tags = parseNameList(asText(raw.tags));
  const search = clampSearch(asSearchTerm(raw.busca));
  return { search: isBlankSearch(search) ? '' : search, phase, tags, order: order ?? DEFAULT_ORDER };
}

// Só o que difere do padrão entra na URL.
export function listSearchParams(filters: ListFilters): ListSearchParams {
  const params: ListSearchParams = {};
  if (!isBlankSearch(filters.search)) params.busca = filters.search;
  if (filters.phase !== null) params.fase = PHASE_PARAMS[filters.phase];
  if (filters.tags.length > 0) params.tags = filters.tags.join(',');
  if (filters.order !== 'recent') params.ordem = ORDER_PARAMS[filters.order];
  return params;
}

export type IncompleteReason = 'sentences' | 'audio' | 'marking';

// Um só motivo por texto, o primeiro passo que falta: frases, depois áudio, depois marcação (alguma frase sem tempo).
// Texto sem variante não tem o que estudar.
export function incompleteReason(
  variants: readonly { sentenceCount: number; hasAudio: boolean; markedCount: number }[],
): IncompleteReason | null {
  if (variants.length === 0 || variants.some((variant) => variant.sentenceCount === 0)) return 'sentences';
  if (variants.some((variant) => !variant.hasAudio)) return 'audio';
  if (variants.some((variant) => variant.markedCount < variant.sentenceCount)) return 'marking';
  return null;
}

type Filterable = Pick<TextSummary, 'phase' | 'tags'>;

// Uma fase por vez; as tags somam (E).
export function filterTexts<T extends Filterable>(
  texts: readonly T[],
  filters: Pick<ListFilters, 'phase' | 'tags'>,
): T[] {
  return texts.filter(
    (text) =>
      (filters.phase === null || text.phase === filters.phase) &&
      filters.tags.every((name) => text.tags.includes(name)),
  );
}

const titleCollator = new Intl.Collator('pt-BR', { sensitivity: 'base' });

// Recentes: cadastro mais novo primeiro. Estudados recentemente: a última escuta ou sessão mais recente primeiro e, no fim,
// os sem estudo na ordem de Recentes. Número: crescente. Título: A a Z sem diferenciar acento, empate pelo número.
export function sortTexts<T extends Pick<TextSummary, 'number' | 'title' | 'lastStudiedAt'> & { createdAt: string }>(
  texts: readonly T[],
  order: TextOrder,
): T[] {
  const sorted = [...texts];
  if (order === 'number') return sorted.sort((a, b) => a.number - b.number);
  if (order === 'title') {
    return sorted.sort((a, b) => titleCollator.compare(a.title, b.title) || a.number - b.number);
  }
  const recent = (a: T, b: T) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.number - a.number;
  if (order === 'studied') {
    return sorted.sort((a, b) => {
      if (a.lastStudiedAt === null || b.lastStudiedAt === null) {
        if (a.lastStudiedAt === b.lastStudiedAt) return recent(a, b);
        return a.lastStudiedAt === null ? 1 : -1;
      }
      return Date.parse(b.lastStudiedAt) - Date.parse(a.lastStudiedAt) || recent(a, b);
    });
  }
  return sorted.sort(recent);
}
