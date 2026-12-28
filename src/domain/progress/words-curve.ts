import type { WordStatus } from '../words/count';
import type { KnownPoint } from './contract';
import { addDays } from './days';

export type WordEvent = {
  wordId: string;
  kind: 'status' | 'group' | 'ungroup';
  // O status que a palavra passa a ter.
  to: WordStatus;
  // Em `group`, a base nova.
  baseWordId: string | null;
  // Dia no fuso do usuário (AAAA-MM-DD).
  day: string;
};

// Toda palavra nasce `new` e solta, e só muda por evento: repetir os eventos na ordem em que valeram dá a situação de
// cada dia. A unidade é a base (ou a própria palavra); agrupada, o status dela não conta. `members` limita às palavras
// de uma tag, e a base de uma delas conta mesmo fora do conjunto.
function replay(members?: ReadonlySet<string>) {
  const status = new Map<string, WordStatus>();
  const base = new Map<string, string>();
  // Quantas palavras do conjunto cada unidade tem.
  const size = new Map<string, number>();
  const seen = new Set<string>();
  let known = 0;
  const counts = (unit: string) => ((size.get(unit) ?? 0) > 0 && status.get(unit) === 'known' ? 1 : 0);
  const resize = (unit: string, by: number) => size.set(unit, (size.get(unit) ?? 0) + by);

  return {
    apply({ wordId, kind, to, baseWordId }: WordEvent) {
      const before = base.get(wordId) ?? wordId;
      let after = before;
      if (kind === 'group') after = baseWordId ?? wordId;
      if (kind === 'ungroup') after = wordId;
      const touched = new Set([wordId, before, after]);
      for (const unit of touched) known -= counts(unit);
      if (members?.has(wordId) !== false) {
        if (!seen.has(wordId)) resize(before, 1);
        seen.add(wordId);
        resize(before, -1);
        resize(after, 1);
      }
      status.set(wordId, to);
      if (after === wordId) base.delete(wordId);
      else base.set(wordId, after);
      for (const unit of touched) known += counts(unit);
    },
    known: () => known,
  };
}

// Um ponto por dia, do primeiro evento até hoje (D12 da 3.1). Os eventos vêm na ordem `changed_at, received_at, id`;
// o de um relógio adiantado, com dia depois de hoje, entra em hoje.
export function wordsCurve(events: readonly WordEvent[], today: string, members?: ReadonlySet<string>): KnownPoint[] {
  const first = events[0];
  if (!first) return [];
  const state = replay(members);
  const points: KnownPoint[] = [];
  let next = 0;
  for (let day = first.day < today ? first.day : today; day <= today; day = addDays(day, 1)) {
    for (let event = events[next]; event && (event.day <= day || day === today); event = events[++next]) {
      state.apply(event);
    }
    points.push({ day, known: state.known() });
  }
  return points;
}

// O primeiro dia em que as conhecidas chegaram a cada total (3.2, D11), com a mesma repetição da curva. Só confere no fim
// de cada operação (`op`, o `received_at` dos eventos dela): no meio de um agrupamento a contagem sobe de passagem.
export function firstDaysKnown(
  events: readonly (WordEvent & { op: string })[],
  today: string,
  targets: readonly number[],
): Map<number, string> {
  const last = new Map(events.map((event, index) => [event.op, index]));
  const state = replay();
  const found = new Map<number, string>();
  // Onde termina a última operação já começada: antes disso há operação pela metade.
  let end = 0;
  for (const [index, event] of events.entries()) {
    state.apply(event);
    end = Math.max(end, last.get(event.op) ?? index);
    if (index < end) continue;
    for (const target of targets) {
      if (!found.has(target) && state.known() >= target) found.set(target, event.day < today ? event.day : today);
    }
  }
  return found;
}
