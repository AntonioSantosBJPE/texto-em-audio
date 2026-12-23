import type { StudySentence, StudyVariant } from '@/domain/study';
import { useClip } from '@/shared/audio/use-clip';

// Por que "Ouvir" fica desligado, ou `null` quando dá para ouvir. O motor só toca trecho com fim depois do início.
export function listenBlockReason(variant: StudyVariant, sentence: StudySentence): string | null {
  if (variant.audioFileId === null) return 'Ainda não há áudio para ouvir.';
  const marked = sentence.startMs !== null && sentence.endMs !== null && sentence.endMs > sentence.startMs;
  return marked ? null : 'Esta frase ainda não foi marcada no áudio.';
}

export function useSentenceAudio(variant: StudyVariant, sentence: StudySentence) {
  const reason = listenBlockReason(variant, sentence);
  const blocked = reason !== null;
  const clip = useClip({
    id: sentence.id,
    variantId: variant.id,
    startMs: blocked ? null : sentence.startMs,
    endMs: blocked ? null : sentence.endMs,
  });
  return { reason, ...clip };
}
