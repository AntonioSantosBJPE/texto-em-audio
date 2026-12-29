import { Link } from '@tanstack/react-router';
import { type ReactNode, useEffect, useRef } from 'react';
import { formatClock } from '@/domain/repeat';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';
import type { Destination } from './card-session';
import { Figure } from './figure';
import { Share } from './share';
import type { Answer } from './use-card-run';

type EndSegment = { label: string; count: number; color: string };

// O fim de uma sessão de cards. "De novo" é a nota 1 nas duas; acertos são as respostas dadas que não foram ela, e os
// cards revisados são os distintos.
export function ReviewEnd({
  title,
  answers,
  elapsedMs,
  segments,
  note,
  back = { to: '/', label: 'Voltar para Hoje' },
}: {
  title: string;
  answers: Answer[];
  elapsedMs: number;
  segments: readonly EndSegment[];
  note?: ReactNode;
  back?: Destination;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const cards = new Set(answers.map((answer) => answer.cardId)).size;
  const again = answers.filter((answer) => answer.rating === 1).length;
  const percent = answers.length ? Math.round(((answers.length - again) / answers.length) * 100) : 0;
  const figures = [
    [`${percent}%`, 'acertos'],
    [formatClock(elapsedMs), 'tempo'],
    [String(again), 'de novo'],
  ] as const;
  return (
    <>
      <div className="rounded-[14px] border border-border bg-card p-4 shadow-card desk:p-6">
        <p className="m-0 font-mono text-[11.5px] tracking-[0.05em] text-muted-foreground uppercase">{title}</p>
        <h1 ref={heading} tabIndex={-1} className="t-page my-2 outline-none">
          {cards === 1 ? '1 card revisado' : `${cards} cards revisados`}
        </h1>
        <div className="my-4 grid grid-cols-3 gap-2">
          {figures.map(([value, label]) => (
            <Figure key={label} value={value} label={label} />
          ))}
        </div>
        <div aria-hidden="true" className="mb-2 flex h-2 overflow-hidden rounded-full bg-muted">
          {segments.map((segment) => (
            <Share key={segment.label} count={segment.count} className={segment.color} />
          ))}
        </div>
        <p className="m-0 flex flex-wrap gap-3 text-[12.5px] text-muted-foreground">
          {segments.map((segment) => (
            <span key={segment.label} className="flex items-center gap-1.5">
              <i className={cn('size-2 rounded-[2px]', segment.color)} />
              {segment.label} {segment.count}
            </span>
          ))}
        </p>
        {note && (
          <p className="m-0 mt-4 flex items-center gap-2 border-t border-border pt-3 text-[13.5px] text-muted-foreground">
            {note}
          </p>
        )}
      </div>
      <Link
        to={back.to}
        search={back.search ?? {}}
        replace={back.replace ?? false}
        className={cn(buttonVariants(), 'mt-3 min-h-11 w-full')}
      >
        {back.label}
      </Link>
    </>
  );
}
