import { useEffect, useRef, useState } from 'react';
import type { DeckCard } from '@/domain/review-queue';
import type { ReviewRating } from '@/domain/review-schedule';
import { createStudyTimeTracker } from '@/shared/study-time/study-time-tracker';

export type Answer = { cardId: string; rating: ReviewRating };

export type CardRules<R, N extends ReviewRating> = {
  // O que se fixa ao revelar e a resposta usa.
  reveal: (card: DeckCard) => R | Promise<R>;
  // Guarda a resposta no aparelho; `again` é o card que volta nesta sessão.
  answer: (card: DeckCard, revealed: R, rating: N) => { stored: false } | { stored: true; again: DeckCard | null };
};

// O tempo da sessão de cards conta como estudo (spec 2.1b, D10).
function useCardStudyTime(studying: boolean) {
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
export function useCardRun<R, N extends ReviewRating>(initial: DeckCard[], rules: CardRules<R, N>) {
  const [remaining, setRemaining] = useState(initial);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [revealed, setRevealed] = useState<R | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  // A vez de cada card na tela: o mesmo card que volta toca de novo.
  const [turn, setTurn] = useState(0);
  const [startedAt] = useState(() => Date.now());
  // Lidos e consumidos na hora: duplo clique ou tecla repetida chega antes de a tela redesenhar.
  const shown = useRef<R | null>(null);
  const revealing = useRef(false);
  const card = remaining[0];
  useCardStudyTime(card !== undefined);

  const reveal = async () => {
    if (!card || revealing.current || shown.current !== null) return;
    revealing.current = true;
    try {
      const next = await rules.reveal(card);
      shown.current = next;
      setRevealed(() => next);
    } finally {
      revealing.current = false;
    }
  };

  const rate = (rating: N) => {
    const current = shown.current;
    if (!card || current === null) return;
    shown.current = null;
    const result = rules.answer(card, current, rating);
    // Sem guardar, a tela fica no card: nunca uma resposta descartada em silêncio.
    if (!result.stored) {
      shown.current = current;
      setSaveFailed(true);
      return;
    }
    setSaveFailed(false);
    setRevealed(null);
    setAnswers((list) => [...list, { cardId: card.cardId, rating }]);
    setTurn((value) => value + 1);
    setRemaining(([, ...rest]) => (result.again ? [...rest, result.again] : rest));
  };

  return { card, left: remaining.length, answers, revealed, saveFailed, turn, startedAt, reveal, rate };
}
