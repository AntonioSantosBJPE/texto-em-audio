// O escopo da revisão (spec 2.1c, D1): "Todos", uma tag ou alguns textos, guardado na URL.
import { normalizeTag } from './tags';
import { asSearchTerm, asText, parseNumberList } from './text-list';

export const SCOPE_MAX_TEXTS = 500;

export type ReviewScope = { kind: 'all' } | { kind: 'tag'; tag: string } | { kind: 'texts'; numbers: number[] };
export type ScopeParams = { tag?: string; textos?: string | number };
export type ScopeText = { textId: string; number: number; tags: readonly string[] };

// `textIds` nulo é "Todos".
export type ResolvedScope = { scope: ReviewScope; textIds: string[] | null };

const ALL: ReviewScope = { kind: 'all' };

const textsScope = (numbers: readonly number[]): ReviewScope => ({
  kind: 'texts',
  numbers: [...numbers].sort((a, b) => a - b),
});

// Valor inválido é ignorado, sem erro. Tag e textos não se combinam: com os dois, valem os textos.
export function parseScope(raw: Record<string, unknown>): ReviewScope {
  const numbers = parseNumberList(asText(raw.textos)).slice(0, SCOPE_MAX_TEXTS);
  if (numbers.length > 0) return textsScope(numbers);
  const tag = normalizeTag(asSearchTerm(raw.tag));
  return tag === '' ? ALL : { kind: 'tag', tag };
}

export function scopeParams(scope: ReviewScope): ScopeParams {
  if (scope.kind === 'all') return {};
  if (scope.kind === 'tag') return { tag: scope.tag };
  const [only, ...others] = scope.numbers;
  if (only === undefined) return {};
  return { textos: others.length === 0 ? only : scope.numbers.join(',') };
}

// A busca do estudo livre (spec 4.4, D14): com `dificeis=1`, treina as frases difíceis do filtro (tag ou textos, como em
// Cards); sem ele, só os textos marcados.
export type FreeSearch = ScopeParams & { dificeis?: 1 };

export function freeSearch(raw: Record<string, unknown>): FreeSearch {
  if (asSearchTerm(raw.dificeis) !== '1') return scopeParams(parseScope({ textos: raw.textos }));
  return { dificeis: 1, ...scopeParams(parseScope(raw)) };
}

// `texts` são os que têm card à vista: tag ou texto que sumiu, foi arquivado ou ficou sem card sai do escopo; sem sobra,
// "Todos".
export function resolveScope(scope: ReviewScope, texts: readonly ScopeText[]): ResolvedScope {
  if (scope.kind === 'all') return { scope: ALL, textIds: null };
  const found = texts.filter((text) =>
    scope.kind === 'tag' ? text.tags.includes(scope.tag) : scope.numbers.includes(text.number),
  );
  if (found.length === 0) return { scope: ALL, textIds: null };
  return {
    scope: scope.kind === 'tag' ? scope : textsScope(found.map((text) => text.number)),
    textIds: found.map((text) => text.textId),
  };
}
