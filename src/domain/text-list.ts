import { clampSearch, isBlankSearch } from './text-search';
import { PHASES, type Phase, type TextSummary } from './texts';
import { countFromTotals, type TextVocabulary, type VocabularyCount } from './words/count';

export const TEXT_ORDERS = ['recent', 'studied', 'easiest', 'number', 'title'] as const;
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
  easiest: 'faceis',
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

type Sortable = Pick<TextSummary, 'id' | 'number' | 'title' | 'phase' | 'lastStudiedAt'> & { createdAt: string };

// Por texto; quem não está aqui não tem palavra que conte (D3).
export type VocabularyByText = ReadonlyMap<string, VocabularyCount>;

export function vocabularyByTextId(rows: readonly TextVocabulary[]): VocabularyByText {
  return new Map(rows.map((row) => [row.textId, countFromTotals(row)]));
}

const recent = (a: Sortable, b: Sortable) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.number - a.number;

// D4 e D5: a porcentagem comparada é a mostrada; concluídos depois dos outros, e sem número por último.
function easiestFirst(vocabulary: VocabularyByText) {
  const rank = (text: Sortable) => {
    if ((vocabulary.get(text.id)?.percent ?? null) === null) return 2;
    return text.phase === 'done' ? 1 : 0;
  };
  return (a: Sortable, b: Sortable) => {
    const group = rank(a) - rank(b);
    if (group !== 0) return group;
    const left = vocabulary.get(a.id);
    const right = vocabulary.get(b.id);
    if (rank(a) === 2 || left === undefined || right === undefined) return recent(a, b);
    return (right.percent ?? 0) - (left.percent ?? 0) || left.new - right.new || a.number - b.number;
  };
}

// Recentes: cadastro mais novo primeiro. Estudados recentemente: a última escuta ou sessão mais recente primeiro e, no fim,
// os sem estudo na ordem de Recentes. Número: crescente. Título: A a Z sem diferenciar acento, empate pelo número. Mais
// fáceis: sem a leitura do vocabulário fica em Recentes (D9, D10).
export function sortTexts<T extends Sortable>(
  texts: readonly T[],
  order: TextOrder,
  vocabulary?: VocabularyByText,
): T[] {
  const sorted = [...texts];
  if (order === 'number') return sorted.sort((a, b) => a.number - b.number);
  if (order === 'title') {
    return sorted.sort((a, b) => titleCollator.compare(a.title, b.title) || a.number - b.number);
  }
  if (order === 'studied') {
    return sorted.sort((a, b) => {
      if (a.lastStudiedAt === null || b.lastStudiedAt === null) {
        if (a.lastStudiedAt === b.lastStudiedAt) return recent(a, b);
        return a.lastStudiedAt === null ? 1 : -1;
      }
      return Date.parse(b.lastStudiedAt) - Date.parse(a.lastStudiedAt) || recent(a, b);
    });
  }
  if (order === 'easiest' && vocabulary !== undefined) return sorted.sort(easiestFirst(vocabulary));
  return sorted.sort(recent);
}

// Abaixo disto, em todos os textos por estudar, a ordem por facilidade ainda ajuda pouco.
export const LOW_TRIAGE_PERCENT = 10;

// D7. `active` são todos os não arquivados e `shown` a lista na tela, já ordenada. Devolve o texto a triar ou null quando
// não há aviso: nenhum por estudar tem número, algum deles chega a 10%, ou não há texto com palavra nova.
export function lowTriageTarget<T extends Sortable>(
  active: readonly T[],
  shown: readonly T[],
  vocabulary: VocabularyByText,
): T | null {
  const percents = active
    .filter((text) => text.phase !== 'done')
    .flatMap((text) => vocabulary.get(text.id)?.percent ?? []);
  if (percents.length === 0 || percents.some((percent) => percent >= LOW_TRIAGE_PERCENT)) return null;
  const hasNew = (text: T) => (vocabulary.get(text.id)?.new ?? 0) > 0;
  const [studied] = sortTexts(
    active.filter((text) => hasNew(text) && text.lastStudiedAt !== null),
    'studied',
  );
  return studied ?? shown.find(hasNew) ?? null;
}
