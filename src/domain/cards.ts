import type { StudyVariant } from './study';

export type CardKind = 'listening' | 'reading';

export type CardContent = { translation: string; hasAudio: boolean; startMs: number | null; endMs: number | null };

// O card tem o que mostrar (spec 2.1a, D2): Leitura pede tradução; Escuta, também o áudio pronto e o trecho marcado.
export function isCardReady(kind: CardKind, content: CardContent): boolean {
  if (content.translation.trim() === '') return false;
  if (kind === 'reading') return true;
  const { hasAudio, startMs, endMs } = content;
  return hasAudio && startMs !== null && endMs !== null && endMs > startMs;
}

export type CardsSummary = { total: number; inCards: number; waiting: number };

// Frases da variante nos cards e, delas, quantas esperam: sem tradução, sem áudio ou sem marcação algum dos dois cards
// ainda não entra na revisão (spec 2.1a, D2).
export function cardsSummary(variant: StudyVariant): CardsSummary {
  const inCards = variant.sentences.filter((sentence) => sentence.inCards);
  const hasAudio = variant.audioFileId !== null;
  return {
    total: variant.sentences.length,
    inCards: inCards.length,
    // A Escuta é a mais exigente: pronta ela, a Leitura também está.
    waiting: inCards.filter((sentence) => !isCardReady('listening', { ...sentence, hasAudio })).length,
  };
}
