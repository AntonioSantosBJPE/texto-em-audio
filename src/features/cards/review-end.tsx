import { Link } from '@tanstack/react-router';
import { useRef } from 'react';
import { formatClock } from '@/domain/repeat';
import type { NextReview } from '@/domain/review-queue';
import { REVIEW_RATINGS, type ReviewRating } from '@/domain/review-schedule';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';
import { cardsLabel, nextReviewWhen } from './next-review';
import type { Answer } from './use-review-session';

export const RATING_LABEL: Record<ReviewRating, string> = { 1: 'De novo', 2: 'Difícil', 3: 'Bom', 4: 'Fácil' };
const RATING_COLOR: Record<ReviewRating, string> = {
  1: 'bg-destructive',
  2: 'bg-[var(--phase-praticar)]',
  3: 'bg-foreground/55',
  4: 'bg-[var(--phase-dominar)]',
};

function Share({ count, className }: { count: number; className: string }) {
  const ref = useRef<HTMLElement>(null);
  useCssVar(ref, '--share', String(count));
  return <i ref={ref} className={cn('h-full grow-(--share) basis-0', className)} />;
}

export function ReviewEnd({
  answers,
  elapsedMs,
  next,
}: {
  answers: Answer[];
  elapsedMs: number;
  next: NextReview | null;
}) {
  const cards = new Set(answers.map((answer) => answer.cardId)).size;
  const count = (rating: ReviewRating) => answers.filter((answer) => answer.rating === rating).length;
  const percent = answers.length ? Math.round(((answers.length - count(1)) / answers.length) * 100) : 0;
  const figures = [
    [`${percent}%`, 'acertos'],
    [formatClock(elapsedMs), 'tempo'],
    [String(count(1)), 'de novo'],
  ] as const;
  return (
    <>
      <div className="rounded-[14px] border border-border bg-card p-4 shadow-card desk:p-6">
        <p className="m-0 font-mono text-[11.5px] tracking-[0.05em] text-muted-foreground uppercase">
          Revisão de hoje concluída
        </p>
        <h1 className="t-page my-2">{cards === 1 ? '1 card revisado' : `${cards} cards revisados`}</h1>
        <div className="my-4 grid grid-cols-3 gap-2 text-center">
          {figures.map(([value, label]) => (
            <div key={label}>
              <b className="block font-read text-2xl">{value}</b>
              <span className="text-[12px] text-muted-foreground">{label}</span>
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="mb-2 flex h-2 overflow-hidden rounded-full bg-muted">
          {REVIEW_RATINGS.map((rating) => (
            <Share key={rating} count={count(rating)} className={RATING_COLOR[rating]} />
          ))}
        </div>
        <p className="m-0 flex flex-wrap gap-3 text-[12.5px] text-muted-foreground">
          {REVIEW_RATINGS.map((rating) => (
            <span key={rating} className="flex items-center gap-1.5">
              <i className={cn('size-2 rounded-full', RATING_COLOR[rating])} />
              {RATING_LABEL[rating].toLowerCase()} {count(rating)}
            </span>
          ))}
        </p>
        {next && (
          <p className="m-0 mt-4 text-[13px] text-muted-foreground">
            Próxima revisão:{' '}
            <b>
              {nextReviewWhen(next)} · {cardsLabel(next.count)}
            </b>
          </p>
        )}
      </div>
      <Link to="/" className={cn(buttonVariants(), 'mt-3 min-h-11 w-full')}>
        Voltar para Hoje
      </Link>
    </>
  );
}
