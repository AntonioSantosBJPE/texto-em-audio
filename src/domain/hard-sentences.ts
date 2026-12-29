// As frases difíceis (spec 4.4): os limites da regra e o que tela e servidor fazem com o resultado dela. Quem decide o que
// é difícil é uma consulta só, em `server/cards/hard-sentences`.
import { type CardKind, isCardReady } from './cards';
import type { DeckCard } from './review-queue';

// D2: erro em tantos dias distintos ou mais, nesta janela (hoje incluído).
export const HARD_WINDOW_DAYS = 30;
export const HARD_MIN_DAYS = 2;
// D6: tantos dias de acerto depois do último erro superam o tipo.
export const HARD_CLEAR_HITS = 2;
export const HARD_PAGE_SIZE = 20;
export const HARD_TRAINING_SIZE = 20;

// Um tipo com erro na frase: em quantos dias, e se já foi superado.
export type HardKind = { kind: CardKind; cardId: string; errors: number; cleared: boolean };

export type HardRow = {
  sentenceId: string;
  textId: string;
  variantId: string;
  textNumber: number;
  textTitle: string;
  // O idioma da frase original, para o leitor de tela pronunciar certo.
  language: string;
  translationLanguage: string;
  sentencePosition: number;
  original: string;
  translation: string;
  startMs: number | null;
  endMs: number | null;
  hasAudio: boolean;
  kinds: HardKind[];
};

// Os textos do filtro: os mesmos dos Cards.
export type HardText = { textId: string; number: number; title: string; tags: string[] };

// `enough`: há respostas contadas em dias bastantes para alguma frase aparecer.
export type HardList = { status: 'ok'; rows: HardRow[]; texts: HardText[]; enough: boolean };

export type HardCount = { status: 'ok'; count: number };

export type HardTraining = { status: 'ok'; cards: DeckCard[] };

// `textIds` nulo é "Todos".
export function hardIn(rows: readonly HardRow[], textIds: readonly string[] | null): HardRow[] {
  if (textIds === null) return [...rows];
  const wanted = new Set(textIds);
  return rows.filter((row) => wanted.has(row.textId));
}

// D9: sem tradução ou sem áudio marcado, a frase inteira fica fora do treino, também na Leitura. É o que a Escuta pede.
export const isTrainable = (row: HardRow): boolean => isCardReady('listening', row);

// D12: as primeiras que dão para treinar, e delas só os tipos ainda não superados.
export function trainingPick(rows: readonly HardRow[]): { rows: HardRow[]; cardIds: string[] } {
  const picked = rows.filter(isTrainable).slice(0, HARD_TRAINING_SIZE);
  return {
    rows: picked,
    cardIds: picked.flatMap((row) => row.kinds.filter((kind) => !kind.cleared).map((kind) => kind.cardId)),
  };
}
