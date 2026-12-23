import { Link } from '@tanstack/react-router';
import { Clock } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { formatClock } from '@/domain/repeat';
import type { NextReview } from '@/domain/review-queue';
import { REVIEW_RATINGS, type ReviewRating } from '@/domain/review-schedule';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';
import { cardsLabel, nextReviewWhen } from './next-review';
import { Share } from './share';
import type { Answer } from './use-review-session';

export const RATING_LABEL: Record<ReviewRating, string> = { 1: 'De novo', 2: 'Difícil', 3: 'Bom', 4: 'Fácil' };
const RATING_COLOR: Record<ReviewRating, string> = {
  1: 'bg-destructive',
  2: 'bg-[var(--phase-praticar)]',
  3: 'bg-foreground/55',
  4: 'bg-[var(--phase-dominar)]',
};

export function ReviewEnd({
  answers,
  elapsedMs,
  next,
}: {
  answers: Answer[];
  elapsedMs: number;
  next: NextReview | null;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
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
        <h1 ref={heading} tabIndex={-1} className="t-page my-2 outline-none">
          {cards === 1 ? '1 card revisado' : `${cards} cards revisados`}
        </h1>
        <div className="my-4 grid grid-cols-3 gap-2">
          {figures.map(([value, label]) => (
            <div key={label} className="rounded-xl border border-border bg-card p-2.5">
              <b className="block font-read text-[22px] leading-[1.1] font-medium">{value}</b>
              <span className="font-mono text-[10.5px] font-medium text-muted-foreground">{label}</span>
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
              <i className={cn('size-2 rounded-[2px]', RATING_COLOR[rating])} />
              {RATING_LABEL[rating].toLowerCase()} {count(rating)}
            </span>
          ))}
        </p>
        {next && (
          <p className="m-0 mt-4 flex items-center gap-2 border-t border-border pt-3 text-[13.5px] text-muted-foreground">
            <Clock aria-hidden="true" className="size-4 shrink-0" />
            <span>
              Próxima revisão:{' '}
              <b className="text-foreground">
                {nextReviewWhen(next)} · {cardsLabel(next.count)}
              </b>
            </span>
          </p>
        )}
      </div>
      <Link to="/" className={cn(buttonVariants(), 'mt-3 min-h-11 w-full')}>
        Voltar para Hoje
      </Link>
    </>
  );
}
