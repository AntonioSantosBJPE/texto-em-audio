import { Link, useSearch } from '@tanstack/react-router';
import { Clock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DeckCard, NextReview } from '@/domain/review-queue';
import { formatInterval, REVIEW_RATINGS, type ReviewRating } from '@/domain/review-schedule';
import { parseScope, type ScopeParams, scopeParams } from '@/domain/review-scope';
import { ScreenAudio } from '@/shared/audio/screen-audio';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { cn } from '@/shared/lib/utils';
import { useReviewQueueState } from '@/shared/review/review-queue';
import { buttonVariants } from '@/shared/ui/button';
import { CardSession, type Grade, LeaveLink } from './card-session';
import { CardsFailure } from './cards-states';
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

function Empty({ leave }: { leave: ScopeParams }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="m-0 font-read text-[22px] leading-[1.35] font-medium outline-none">
        Nada para revisar agora.
      </h1>
      <Link to="/cards" search={leave} className={cn(buttonVariants(), 'mt-3 min-h-11 w-full')}>
        Voltar para Cards
      </Link>
    </>
  );
}

function Run({ initial, next }: { initial: DeckCard[]; next: NextReview | null }) {
  const { pending } = useReviewQueueState();
  const leave = useLeaveSearch();
  const run = useReviewSession(initial);
  return (
    <CardSession
      run={run}
      leave={leave}
      title="Revisão de hoje"
      badge={(card) => card.reps === 0 && <NewBadge />}
      grades={GRADES}
      // Só com as respostas entregues o "próxima revisão" do servidor conta as de agora.
      end={(elapsedMs) => <End answers={run.answers} elapsedMs={elapsedMs} next={pending === 0 ? next : null} />}
    />
  );
}

function Session() {
  const { queueFor, deck, isRefetchError } = useReviewDeck();
  const { textIds } = useScope('/cards/revisar', deck.texts, !isRefetchError);
  // A sessão é uma foto da entrada: escopo ou limite que mudem depois não a alteram.
  const [initial] = useState(() => queueFor(textIds).cards);
  const leave = useLeaveSearch();
  if (initial.length === 0) return <Empty leave={leave} />;
  return <Run initial={initial} next={deck.next} />;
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
  const leave = useLeaveSearch();
  return (
    <FocusFrame>
      <LeaveLink search={leave} />
      <h1 className="sr-only">Revisão de hoje</h1>
      <CardsFailure />
    </FocusFrame>
  );
}
