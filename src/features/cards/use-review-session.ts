import { useEffect, useRef, useState } from 'react';
import { type DeckCard, isLearningState } from '@/domain/review-queue';
import { previewReview, type ReviewRating, type ScheduledReview } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import { getReviewQueue } from '@/shared/review/review-queue';
import { createStudyTimeTracker } from '@/shared/study-time/study-time-tracker';

export type Preview = Record<ReviewRating, ScheduledReview>;
export type Answer = { cardId: string; rating: ReviewRating };

// O tempo da revisão conta como estudo (spec 2.1b, D10).
function useReviewStudyTime(studying: boolean) {
  useEffect(() => {
    // No fim, ou sem nada para revisar, o relógio para.
    if (!studying) return;
    const tracker = createStudyTimeTracker({
      mode: 'cards',
      countsPulse: () => true,
      isPlaying: (state) => state.status === 'playing' && Boolean(state.clip),
    });
    tracker.setInteractive(true);
    return () => {
      tracker.dispose();
    };
  }, [studying]);
}

// Os cards são os da entrada: a releitura do baralho não mexe na sessão aberta. O card que volta vai para o fim.
export function useReviewSession(initial: DeckCard[]) {
  const [remaining, setRemaining] = useState(initial);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  // A vez de cada card na tela: o mesmo card que volta toca de novo.
  const [turn, setTurn] = useState(0);
  const [startedAt] = useState(() => Date.now());
  // Lidos e consumidos na hora: duplo clique ou tecla repetida chega antes de a tela redesenhar.
  const shown = useRef<Preview | null>(null);
  const revealing = useRef(false);
  const card = remaining[0];
  useReviewStudyTime(card !== undefined);

  const reveal = async () => {
    if (!card || revealing.current || shown.current) return;
    revealing.current = true;
    try {
      // O horário da resposta é o da revelação: os intervalos nos botões são os que serão gravados.
      const next = await previewReview(card, new Date().toISOString());
      shown.current = next;
      setPreview(next);
    } finally {
      revealing.current = false;
    }
  };

  const rate = (rating: ReviewRating) => {
    const current = shown.current;
    if (!card || !current) return;
    shown.current = null;
    const { at, next } = current[rating];
    const stored = getReviewQueue()?.put({
      id: newId(),
      cardId: card.cardId,
      sentenceId: card.sentenceId,
      textId: card.textId,
      kind: card.kind,
      rating,
      round: card.reps,
      reviewedAt: at,
      previousReviewAt: card.lastReviewAt,
      next,
    });
    // Sem guardar, a tela fica no card: nunca uma resposta descartada em silêncio.
    if (!stored) {
      shown.current = current;
      setSaveFailed(true);
      return;
    }
    setSaveFailed(false);
    setPreview(null);
    setAnswers((list) => [...list, { cardId: card.cardId, rating }]);
    setTurn((value) => value + 1);
    setRemaining(([, ...rest]) => (isLearningState(next.state) ? [...rest, { ...card, ...next }] : rest));
  };

  return { card, left: remaining.length, answers, preview, saveFailed, turn, startedAt, reveal, rate };
}
