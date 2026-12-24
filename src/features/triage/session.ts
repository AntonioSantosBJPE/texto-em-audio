import type { WordStatus } from '@/domain/words/count';
import type { Word } from '@/domain/words/ops';

// A sessão da triagem em função pura. A lista é fixada na entrada (os termos que estavam novos); o estado de cada
// item vem vivo das palavras, então voltar, trocar e separar aparecem sem guardar nada aqui.

export type SessionEntry = {
  // O item de origem (frase, sugestões); não muda.
  origin: string;
  // A palavra mostrada: a base que continua nova toma o lugar da forma (design §7, item 3).
  term: string;
  status: WordStatus;
  baseTerm: string | null;
  decided: boolean;
};

// Um pendente da entrada: a unidade (`term`) e o item de onde veio a frase (`origin`). Os dois diferem quando a tela
// entra com o agrupamento ainda não confirmado, que o servidor não viu.
export type Pending = { origin: string; term: string };

// Os pendentes de quem entra: unidades com status `new`, na ordem dos itens.
export function pendingItems(items: readonly { term: string }[], words: readonly Word[]): Pending[] {
  const byTerm = new Map(words.map((word) => [word.term, word]));
  const found = new Map<string, Pending>();
  for (const { term: origin } of items) {
    const word = byTerm.get(origin);
    const unit = word?.baseTerm == null ? word : byTerm.get(word.baseTerm);
    if (unit !== undefined && unit.status === 'new' && !found.has(unit.term)) {
      found.set(unit.term, { origin, term: unit.term });
    }
  }
  return [...found.values()];
}

export function sessionEntries(pending: readonly Pending[], words: readonly Word[]): SessionEntry[] {
  const byTerm = new Map(words.map((word) => [word.term, word]));
  const taken = new Set(pending.map((item) => item.term));
  return pending.map(({ origin, term }) => {
    const form = byTerm.get(term);
    const base = form?.baseTerm == null ? undefined : byTerm.get(form.baseTerm);
    let word = form;
    if (base !== undefined && base.status === 'new' && !taken.has(base.term)) {
      taken.add(base.term);
      word = base;
    }
    const status = word?.status ?? 'new';
    const baseTerm = word?.baseTerm ?? null;
    return { origin, term: word?.term ?? term, status, baseTerm, decided: baseTerm !== null || status !== 'new' };
  });
}

// A próxima sem decisão depois de `from`, dando a volta; sem nenhuma, a posição do fim (`entries.length`).
export function nextUndecided(entries: readonly SessionEntry[], from: number): number {
  for (let step = 1; step <= entries.length; step += 1) {
    const index = (from + step) % entries.length;
    if (entries[index]?.decided === false) return index;
  }
  return entries.length;
}

// ← e → param nas pontas. O fim ("Triagem concluída") só existe quando não sobra palavra sem decisão.
export function move(entries: readonly SessionEntry[], from: number, delta: -1 | 1): number {
  const last = entries.some((entry) => !entry.decided) ? entries.length - 1 : entries.length;
  return Math.min(Math.max(from + delta, 0), Math.max(last, 0));
}

export type Tally = { total: number; decided: number; known: number; learning: number; ignored: number };

export function tally(entries: readonly SessionEntry[]): Tally {
  const count = { total: entries.length, decided: 0, known: 0, learning: 0, ignored: 0 };
  for (const { decided, status } of entries) {
    if (!decided) continue;
    count.decided += 1;
    if (status !== 'new') count[status] += 1;
  }
  return count;
}
