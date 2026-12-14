import { useCallback } from 'react';
import type { StudySentence, StudyVariant } from '@/domain/study';
import { getPlayer } from '@/shared/audio/player';

// Por que "Ouvir" fica desligado, ou `null` quando dá para ouvir. O motor só toca trecho com fim depois do início.
export function listenBlockReason(variant: StudyVariant, sentence: StudySentence): string | null {
  if (variant.audioFileId === null) return 'Ainda não há áudio para ouvir.';
  const marked = sentence.startMs !== null && sentence.endMs !== null && sentence.endMs > sentence.startMs;
  return marked ? null : 'Esta frase ainda não foi marcada no áudio.';
}

// "Ouvir" toca do início da frase e para no fim; apertar de novo recomeça (o motor trata o trecho repetido).
export function useSentenceAudio(variant: StudyVariant, sentence: StudySentence) {
  const reason = listenBlockReason(variant, sentence);
  const { startMs, endMs } = sentence;
  const listen = useCallback(() => {
    if (reason !== null || startMs === null || endMs === null) return;
    getPlayer()?.playClip(variant.id, startMs, endMs);
  }, [reason, variant.id, startMs, endMs]);
  return { reason, listen };
}
