// A lista das frases difíceis que espera enquanto uma frase está aberta no texto (spec 4.4, D11). Só memória: recarregar lê
// de novo.
import type { HardList } from '@/domain/hard-sentences';
import { takeRemovedSentences } from '@/shared/cards/removed-sentences';

export type HeldList = {
  // A chave da entrada do histórico: só o "voltar" para ela restaura.
  entry: string;
  userId: string;
  data: HardList;
  shown: number;
  revealed: ReadonlySet<string>;
  // A frase que abriu o texto; nula depois que ela sai dos cards.
  sentenceId: string | null;
};

let held: HeldList | null = null;

export function holdList(list: HeldList): void {
  // O que foi tirado antes de sair já não está na lista.
  takeRemovedSentences();
  held = list;
}

export function dropHeldList(): void {
  held = null;
}

export function matchingList(userId: string, entry: string | undefined): HeldList | null {
  return held !== null && held.userId === userId && held.entry === entry ? held : null;
}

// Na volta, as frases tiradas dos cards durante a consulta saem do que foi guardado.
export function restoreList(userId: string, entry: string | undefined): HeldList | null {
  const found = matchingList(userId, entry);
  if (!found) return null;
  const gone = takeRemovedSentences();
  if (gone.size > 0) {
    held = {
      ...found,
      data: { ...found.data, rows: found.data.rows.filter((row) => !gone.has(row.sentenceId)) },
      sentenceId: found.sentenceId !== null && gone.has(found.sentenceId) ? null : found.sentenceId,
    };
  }
  return held;
}
