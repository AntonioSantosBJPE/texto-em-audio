import { useSearch } from '@tanstack/react-router';
import { Clock } from 'lucide-react';
import { useState } from 'react';
import type { DeckCard, NextReview } from '@/domain/review-queue';
import { formatInterval, REVIEW_RATINGS, type ReviewRating } from '@/domain/review-schedule';
import { parseScope, scopeParams } from '@/domain/review-scope';
import { ScreenAudio } from '@/shared/audio/screen-audio';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { useReviewQueueEmpty } from '@/shared/review/review-waiting';
import { CardSession, EmptySession, type Grade, SessionError } from './card-session';
import { type HeldSession, useAccountId, useHeldSession } from './held-session';
import { cardsLabel, nextReviewWhen } from './next-review';
import { NewBadge } from './review-card';
import { ReviewEnd } from './review-end';
import type { Answer } from './use-card-run';
import { useReviewDeck } from './use-review-deck';
import { type Preview, useReviewSession } from './use-review-session';
import { useScope } from './use-scope';

// Sair volta ao escopo de onde a sessão veio.
function useLeaveSearch() {
  return scopeParams(parseScope(useSearch({ strict: false }) as Record<string, unknown>));
}

const RATING_LABEL: Record<ReviewRating, string> = { 1: 'De novo', 2: 'Difícil', 3: 'Bom', 4: 'Fácil' };
const RATING_COLOR: Record<ReviewRating, string> = {
  1: 'bg-destructive',
  2: 'bg-[var(--phase-praticar)]',
  3: 'bg-foreground/55',
  4: 'bg-[var(--phase-dominar)]',
};

const GRADES: readonly Grade<Preview, ReviewRating>[] = REVIEW_RATINGS.map((rating) => ({
  rating,
  label: RATING_LABEL[rating],
  detail: (preview) => <small className="font-mono text-[11px]">{formatInterval(preview[rating])}</small>,
  tone: rating === 1 ? 'again' : rating === 3 ? 'good' : 'plain',
}));

function End({ answers, elapsedMs, next }: { answers: Answer[]; elapsedMs: number; next: NextReview | null }) {
  return (
    <ReviewEnd
      title="Revisão de hoje concluída"
      answers={answers}
      elapsedMs={elapsedMs}
      segments={REVIEW_RATINGS.map((rating) => ({
        label: RATING_LABEL[rating].toLowerCase(),
        count: answers.filter((answer) => answer.rating === rating).length,
        color: RATING_COLOR[rating],
      }))}
      note={
        next && (
          <>
            <Clock aria-hidden="true" className="size-4 shrink-0" />
            <span>
              Próxima revisão:{' '}
              <b className="text-foreground">
                {nextReviewWhen(next)} · {cardsLabel(next.count)}
              </b>
            </span>
          </>
        )
      }
    />
  );
}

type RunProps = {
  initial: DeckCard[];
  next: NextReview | null;
  dayEndMs: number | null;
  held: HeldSession<Preview, ReviewRating> | null;
};

function Run({ initial, next, dayEndMs, held }: RunProps) {
  const nothingWaiting = useReviewQueueEmpty();
  const leave = useLeaveSearch();
  const userId = useAccountId();
  const run = useReviewSession(initial, { kind: 'review', userId, dayEndMs, next }, held);
  return (
    <CardSession
      run={run}
      leave={leave}
      title="Revisão de hoje"
      badge={(card) => card.reps === 0 && <NewBadge />}
      grades={GRADES}
      // Só com as respostas entregues o "próxima revisão" do servidor conta as de agora.
      end={(elapsedMs) => <End answers={run.answers} elapsedMs={elapsedMs} next={nothingWaiting ? next : null} />}
    />
  );
}

const NOTHING = 'Nada para revisar agora.';

// Voltando do texto, a sessão continua sem ler o baralho (vale sem rede).
function Session() {
  const held = useHeldSession<Preview, ReviewRating>('review');
  const leave = useLeaveSearch();
  if (held === null) return <FreshSession />;
  const { remaining, answers } = held.run;
  if (remaining.length === 0 && answers.length === 0) return <EmptySession message={NOTHING} leave={leave} />;
  return <Run initial={remaining} next={held.next} dayEndMs={held.dayEndMs} held={held} />;
}

function FreshSession() {
  const { queueFor, deck, isRefetchError } = useReviewDeck();
  const { textIds } = useScope('/cards/revisar', deck.texts, !isRefetchError);
  // A sessão é uma foto da entrada: escopo ou limite que mudem depois não a alteram.
  const [initial] = useState(() => queueFor(textIds).cards);
  const leave = useLeaveSearch();
  if (initial.length === 0) return <EmptySession message={NOTHING} leave={leave} />;
  return <Run initial={initial} next={deck.next} dayEndMs={Date.parse(deck.dayEndIso)} held={null} />;
}

export function ReviewPage() {
  return (
    <FocusFrame>
      {/* Antes da sessão: o efeito dele pausa o que tocava antes de o card pôr o trecho dele. */}
      <ScreenAudio />
      <Session />
    </FocusFrame>
  );
}

export function ReviewError() {
  return <SessionError title="Revisão de hoje" leave={useLeaveSearch()} />;
}
