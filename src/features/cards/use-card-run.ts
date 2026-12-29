import { useEffect, useRef, useState } from 'react';
import type { DeckCard } from '@/domain/review-queue';
import type { ReviewRating } from '@/domain/review-schedule';
import { createStudyTimeTracker } from '@/shared/study-time/study-time-tracker';

export type Answer = { cardId: string; rating: ReviewRating };

export type CardRules<R, N extends ReviewRating> = {
  // O que se fixa ao revelar e a resposta usa.
  reveal: (card: DeckCard) => R | Promise<R>;
  // Guarda a resposta no aparelho; `again` é o card que volta nesta sessão.
  // `undo` guarda o desfazer dessa resposta no aparelho; `false` quando não deu.
  answer: (
    card: DeckCard,
    revealed: R,
    rating: N,
  ) => { stored: false } | { stored: true; again: DeckCard | null; undo: () => boolean };
};

// A última resposta, com o que a sessão era antes dela (spec 4.5, D2: um passo só).
type Step<N> = { remaining: DeckCard[]; answers: Answer[]; rating: N; undo: () => boolean };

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
  // A nota que dá para desfazer; o passo dela fica no `ref`.
  const [undoable, setUndoable] = useState<N | null>(null);
  const [undoFailed, setUndoFailed] = useState(false);
  const [undone, setUndone] = useState(false);
  // A vez de cada card na tela: o mesmo card que volta toca de novo.
  const [turn, setTurn] = useState(0);
  const [startedAt] = useState(() => Date.now());
  // Lidos e consumidos na hora: duplo clique ou tecla repetida chega antes de a tela redesenhar.
  const shown = useRef<R | null>(null);
  const revealing = useRef(false);
  const step = useRef<Step<N> | null>(null);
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
    step.current = { remaining, answers, rating, undo: result.undo };
    setUndoable(() => rating);
    setUndoFailed(false);
    setUndone(false);
    setRevealed(null);
    setAnswers((list) => [...list, { cardId: card.cardId, rating }]);
    setTurn((value) => value + 1);
    setRemaining(([, ...rest]) => (result.again ? [...rest, result.again] : rest));
  };

  // O card volta na frente, já revelado, e a cópia que tinha ido para o fim sai (D3).
  const undo = async () => {
    const last = step.current;
    const previous = last?.remaining[0];
    if (!last || !previous || revealing.current) return;
    // Consumido na hora: clique ou tecla dupla desfaz uma vez.
    step.current = null;
    if (!last.undo()) {
      step.current = last;
      setUndoFailed(true);
      return;
    }
    // Enquanto recalcula, nem nota nem espaço valem.
    shown.current = null;
    revealing.current = true;
    try {
      const next = await rules.reveal(previous);
      shown.current = next;
      setRevealed(() => next);
      setRemaining(last.remaining);
      setAnswers(last.answers);
      setTurn((value) => value + 1);
      setUndoable(null);
      setUndoFailed(false);
      setSaveFailed(false);
      setUndone(true);
    } finally {
      revealing.current = false;
    }
  };

  return {
    card,
    left: remaining.length,
    answers,
    revealed,
    saveFailed,
    undoable,
    undoFailed,
    undone,
    turn,
    startedAt,
    reveal,
    rate,
    undo,
  };
}
