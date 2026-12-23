import type { StudyVariant } from './study';

export type CardsSummary = { total: number; inCards: number; waiting: number };

// Frases da variante nos cards e, delas, quantas esperam: sem tradução, sem áudio ou sem marcação algum dos dois cards
// ainda não entra na revisão (spec 2.1a, D2).
export function cardsSummary(variant: StudyVariant): CardsSummary {
  const inCards = variant.sentences.filter((sentence) => sentence.inCards);
  const hasAudio = variant.audioFileId !== null;
  return {
    total: variant.sentences.length,
    inCards: inCards.length,
    waiting: inCards.filter((sentence) => !hasAudio || sentence.startMs === null || sentence.translation.trim() === '')
      .length,
  };
}
