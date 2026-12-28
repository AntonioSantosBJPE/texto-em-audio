// Regra pura da playlist (spec 1.10, design 3.1): quais textos entram, em que ordem e como a URL guarda o critério.
// Sem relógio e sem `Math.random`: o embaralhar recebe a semente, para a mesma semente dar a mesma ordem.
import { PLAYABLE_MAX_VARIANTS } from './audio';
import { asText, PHASE_PARAMS, parseNameList, parseNumberList } from './text-list';
import { PHASES, type Phase } from './texts';

export type PlayableText = {
  textId: string;
  number: number;
  title: string;
  phase: Phase;
  tags: readonly string[];
  variantId: string;
  durationMs: number;
  listens: number;
  // A última escuta de qualquer fase (ISO 8601) e há quantos dias de calendário foi; `null` se nunca.
  lastListenedAt: string | null;
  idleDays: number | null;
};

// `oldest` é a playlist "Há mais tempo sem ouvir" (spec 4.9, D8); a ordem normal é a do número do texto.
export type QueueOrder = 'number' | 'oldest';

type Orderable = Pick<PlayableText, 'number'> & Partial<Pick<PlayableText, 'lastListenedAt'>>;

export type CriterionMode = 'phase' | 'tags' | 'texts';

// Um critério por vez (D5); dentro dele, qualquer um dos escolhidos entra. Os campos dos outros modos ficam guardados para
// quando o usuário voltar a eles, mas não contam.
export type Criterion = {
  mode: CriterionMode;
  phases: readonly Phase[];
  tags: readonly string[];
  numbers: readonly number[];
};

export const EMPTY_CRITERION: Criterion = { mode: 'phase', phases: [], tags: [], numbers: [] };

export const OUVIR_MAX_TAGS = 50;
export const OUVIR_MAX_TEXTS = PLAYABLE_MAX_VARIANTS;
const QUICK_TAG_COUNT = 2;

const byNumber = (a: { number: number }, b: { number: number }) => a.number - b.number;

export function selectTexts<T extends Pick<PlayableText, 'textId' | 'number' | 'phase' | 'tags'>>(
  texts: readonly T[],
  criterion: Criterion,
): T[] {
  const matches = (text: T): boolean => {
    if (criterion.mode === 'phase') return criterion.phases.includes(text.phase);
    if (criterion.mode === 'tags') return text.tags.some((name) => criterion.tags.includes(name));
    return criterion.numbers.includes(text.number);
  };
  const seen = new Set<string>();
  return texts
    .filter(matches)
    .sort(byNumber)
    .filter((text) => {
      if (seen.has(text.textId)) return false;
      seen.add(text.textId);
      return true;
    });
}

// Todas as fases, com 0 nas que não têm texto tocável: quem desenha decide esconder.
export function phaseCounts(texts: readonly Pick<PlayableText, 'phase'>[]): Record<Phase, number> {
  const counts: Record<Phase, number> = { new: 0, unraveling: 0, practicing: 0, mastering: 0, done: 0 };
  for (const text of texts) counts[text.phase] += 1;
  return counts;
}

// Só tags com texto tocável; mais textos primeiro, empate pelo nome. A tag repetida no mesmo texto conta uma vez.
export function tagCounts(texts: readonly Pick<PlayableText, 'tags'>[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const text of texts) {
    for (const name of new Set(text.tags)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
}

export type QuickList = {
  key: string;
  label: string;
  criterion: Criterion;
  order: QueueOrder;
  count: number;
  durationMs: number;
};

export function summarize(items: readonly Pick<PlayableText, 'durationMs'>[]): { count: number; durationMs: number } {
  return { count: items.length, durationMs: items.reduce((sum, item) => sum + item.durationMs, 0) };
}

// D4: Concluídos e Dominando, mais as duas tags com mais textos. A que não tem texto não sai.
export function quickLists(texts: readonly PlayableText[]): QuickList[] {
  const done: Criterion = { ...DEFAULT_CRITERION, mode: 'phase', phases: ['done'] };
  const candidates: (Omit<QuickList, 'count' | 'durationMs' | 'order'> & { order?: QueueOrder })[] = [
    { key: 'phase:done', label: 'Concluídos', criterion: done },
    { key: 'oldest', label: 'Há mais tempo sem ouvir', criterion: done, order: 'oldest' },
    {
      key: 'phase:mastering',
      label: 'Dominando',
      criterion: { ...DEFAULT_CRITERION, mode: 'phase', phases: ['mastering'] },
    },
    ...tagCounts(texts)
      .slice(0, QUICK_TAG_COUNT)
      .map(({ tag }) => ({
        key: `tag:${tag}`,
        label: tag,
        criterion: { ...DEFAULT_CRITERION, mode: 'tags' as const, tags: [tag] },
      })),
  ];
  return candidates
    .map((candidate) => ({
      order: 'number' as const,
      ...candidate,
      ...summarize(selectTexts(texts, candidate.criterion)),
    }))
    .filter((quick) => quick.count > 0);
}

// Fisher-Yates com mulberry32: a mesma semente dá a mesma ordem. Não muda a entrada.
export function shuffleWithSeed<T>(items: readonly T[], seed: number): T[] {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const held = result[i] as T;
    result[i] = result[j] as T;
    result[j] = held;
  }
  return result;
}

// A edição manual da prévia, por número do texto: o que saiu e a ordem escolhida (`null` = a padrão).
export type QueueEdit = { removed: readonly number[]; order: readonly number[] | null };
export const NO_EDIT: QueueEdit = { removed: [], order: null };

// Embaralhado, a ordem manual é descartada (D8: cada "Tocar fila" sorteia de novo). Senão vale `edit.order` e, no que ela não
// cita, o número ascendente. Passa de 500: corta nos primeiros, depois do sorteio, e avisa.
export function buildQueue<T extends Orderable>(
  selected: readonly T[],
  edit: QueueEdit,
  options: { shuffle: boolean; seed: number; order?: QueueOrder },
): { items: T[]; truncated: boolean } {
  // Nunca ouvido (sem data) vem primeiro; o empate fica na ordem do número, porque o `sort` é estável.
  const heard = (item: T) => item.lastListenedAt ?? '';
  const byNumbers = [...selected].sort(byNumber);
  const sorted =
    options.order === 'oldest'
      ? byNumbers.sort((a, b) => (heard(a) < heard(b) ? -1 : heard(a) > heard(b) ? 1 : 0))
      : byNumbers;
  const isKept = (item: T) => !edit.removed.includes(item.number);
  let ordered: T[];
  if (options.shuffle) {
    // Sorteia tudo e só depois tira os removidos: tirar um da prévia não embaralha os outros de novo.
    ordered = shuffleWithSeed(sorted, options.seed).filter(isKept);
  } else if (edit.order === null) {
    ordered = sorted.filter(isKept);
  } else {
    const order = edit.order;
    // Os que a ordem não cita ficam no fim, por número (`sorted` já está assim e o `sort` é estável).
    ordered = sortByRank(sorted.filter(isKept), (item) => order.indexOf(item.number));
  }
  return { items: ordered.slice(0, PLAYABLE_MAX_VARIANTS), truncated: ordered.length > PLAYABLE_MAX_VARIANTS };
}

export type PlaylistPlan = {
  variantIds: string[];
  // A forma de `PlaylistInit` do motor (`shared/audio`); o domínio não importa o motor.
  init: { origin: string; repeat: boolean; shuffled: boolean; baseOrder: string[]; rate: number };
  truncated: boolean;
};

// A fila que "Tocar" entrega ao motor, de Ouvir e da Hoje: seleção pelo critério, ordem (sorteada pela semente ou a
// manual) e a ordem-base de antes do sorteio. Vazia quando nada casa.
export function planPlaylist<
  T extends Pick<PlayableText, 'textId' | 'number' | 'phase' | 'tags' | 'variantId'> & Orderable,
>(
  texts: readonly T[],
  options: {
    criterion: Criterion;
    edit: QueueEdit;
    shuffle: boolean;
    repeat: boolean;
    seed: number;
    rate: number;
    order?: QueueOrder;
  },
): PlaylistPlan {
  const { criterion, edit, shuffle, repeat, seed, rate, order = 'number' } = options;
  const selected = selectTexts(texts, criterion);
  const queue = buildQueue(selected, edit, { shuffle, seed, order });
  const base = buildQueue(selected, edit, { shuffle: false, seed, order });
  return {
    variantIds: queue.items.map((item) => item.variantId),
    init: {
      origin: queueKey(criterion, order),
      repeat,
      shuffled: shuffle,
      baseOrder: base.items.map((item) => item.variantId),
      rate,
    },
    truncated: queue.truncated,
  };
}

// Ordena pelo índice na ordem dada (-1, fora dela, vai para o fim); empate mantém a ordem de entrada.
function sortByRank<T>(items: readonly T[], indexOf: (item: T) => number): T[] {
  const rank = (item: T) => {
    const at = indexOf(item);
    return at === -1 ? Number.POSITIVE_INFINITY : at;
  };
  return [...items].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra === rb) return 0;
    return ra < rb ? -1 : 1;
  });
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const inside = (at: number) => Number.isInteger(at) && at >= 0 && at < list.length;
  if (!inside(from) || !inside(to)) return [...list];
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as T);
  return next;
}

// Posição fora da lista (ou fracionada) não casa com nenhum item: nada sai.
export function removeAt<T>(list: readonly T[], at: number): T[] {
  return list.filter((_, position) => position !== at);
}

// D8: a fila que toca mantém da primeira faixa até a atual (`index`) e só as seguintes mudam: sorteadas com a semente (ligado) ou
// na ordem-base de antes do sorteio (desligado; o que a base não cita vai para o fim, na ordem em que estava).
export function reorderRest<T>(
  queue: readonly T[],
  index: number,
  baseOrder: readonly T[],
  options: { shuffle: boolean; seed: number },
): T[] {
  const head = queue.slice(0, index + 1);
  const rest = queue.slice(index + 1);
  if (options.shuffle) return [...head, ...shuffleWithSeed(rest, options.seed)];
  return [...head, ...sortByRank(rest, (item) => baseOrder.indexOf(item))];
}

const sortedPhases = (phases: readonly Phase[]) => PHASES.filter((phase) => phases.includes(phase));
const sortedTags = (tags: readonly string[]) => [...tags].sort();
const sortedNumbers = (numbers: readonly number[]) => [...numbers].sort((a, b) => a - b);

// Texto canônico do critério: só o modo ativo conta, em ordem fixa. É o `origin` da fila no motor.
export function criterionKey(criterion: Criterion): string {
  if (criterion.mode === 'phase') return `phase:${sortedPhases(criterion.phases).join(',')}`;
  if (criterion.mode === 'tags') return `tags:${JSON.stringify(sortedTags(criterion.tags))}`;
  return `texts:${sortedNumbers(criterion.numbers).join(',')}`;
}

// O `origin` da fila: a mesma seleção em outra ordem é outra fila.
export function queueKey(criterion: Criterion, order: QueueOrder): string {
  const key = criterionKey(criterion);
  return order === 'oldest' ? `${key}|antigos` : key;
}

// Há próxima faixa? O mini-player e o motor leem a mesma regra: repetir com mais de uma faixa volta à primeira.
export function canGoNext(state: {
  index: number;
  queue: readonly unknown[];
  playlist: { repeat: boolean } | null;
}): boolean {
  if (state.index + 1 < state.queue.length) return true;
  return state.playlist?.repeat === true && state.queue.length > 1;
}

// ---- URL de /ouvir (spec 1.10, design 3.1): `?modo=fase|tags|textos` `fases=` `tags=` `textos=` `embaralhar=nao` `repetir=sim`.

export type OuvirSearch = { criterion: Criterion; shuffle: boolean; repeat: boolean; order: QueueOrder };
export type OuvirSearchParams = {
  modo?: string;
  fases?: string;
  tags?: string;
  // Um número só sai como número: o roteador poria aspas (`%222%22`) num texto que parece número.
  textos?: string | number;
  embaralhar?: string;
  repetir?: string;
  ordem?: string;
};

// Sem `fases` na URL, a montagem começa em Dominando e Concluídos, como o protótipo. Escolher nenhuma fase escreve `fases=`
// (vazio): é diferente de a URL não dizer nada.
export const DEFAULT_PHASES: readonly Phase[] = ['mastering', 'done'];
export const DEFAULT_CRITERION: Criterion = { ...EMPTY_CRITERION, phases: DEFAULT_PHASES };
export const DEFAULT_OUVIR_SEARCH: OuvirSearch = {
  criterion: DEFAULT_CRITERION,
  shuffle: true,
  repeat: false,
  order: 'number',
};

const MODE_PARAMS: Record<CriterionMode, string> = { phase: 'fase', tags: 'tags', texts: 'textos' };

// Valor inválido, repetido ou acima do limite é ignorado, sem erro.
export function parseOuvirSearch(raw: Record<string, unknown>): OuvirSearch {
  const modeParam = asText(raw.modo);
  const mode = (Object.keys(MODE_PARAMS) as CriterionMode[]).find((candidate) => MODE_PARAMS[candidate] === modeParam);
  const phaseParams = parseNameList(asText(raw.fases));
  const phases =
    typeof raw.fases !== 'string'
      ? DEFAULT_PHASES
      : PHASES.filter((phase) => phaseParams.includes(PHASE_PARAMS[phase]));
  const tags = parseNameList(asText(raw.tags)).slice(0, OUVIR_MAX_TAGS);
  const numbers = parseNumberList(asText(raw.textos)).slice(0, OUVIR_MAX_TEXTS);
  return {
    criterion: { mode: mode ?? 'phase', phases, tags, numbers },
    shuffle: asText(raw.embaralhar) !== 'nao',
    repeat: asText(raw.repetir) === 'sim',
    order: asText(raw.ordem) === 'antigos' ? 'oldest' : 'number',
  };
}

// Só o que difere do padrão entra na URL.
export function ouvirSearchParams(search: OuvirSearch): OuvirSearchParams {
  const { criterion } = search;
  const params: OuvirSearchParams = {};
  if (criterion.mode !== 'phase') params.modo = MODE_PARAMS[criterion.mode];
  const phases = sortedPhases(criterion.phases);
  if (phases.join(',') !== sortedPhases(DEFAULT_PHASES).join(','))
    params.fases = phases.map((phase) => PHASE_PARAMS[phase]).join(',');
  if (criterion.tags.length > 0) params.tags = criterion.tags.join(',');
  const [only, ...others] = sortedNumbers(criterion.numbers);
  if (only !== undefined) params.textos = others.length === 0 ? only : [only, ...others].join(',');
  if (!search.shuffle) params.embaralhar = 'nao';
  if (search.repeat) params.repetir = 'sim';
  if (search.order === 'oldest') params.ordem = 'antigos';
  return params;
}
