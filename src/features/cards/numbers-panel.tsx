import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type { CardStats } from '@/domain/card-stats';
import { type DeckCard, type DeckText, scheduledToday } from '@/domain/review-queue';
import { scopeParams } from '@/domain/review-scope';
import type { DayWindow } from '@/domain/today';
import { SectionLabel } from '@/shared/components/section-label';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { plural } from '@/shared/lib/labels';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { getCardStats } from './cards.server';
import { NumbersError } from './numbers-error';
import type { CountFor } from './scope-options';

const TEXTS_SHOWN = 5;
const BOX = 'rounded-[14px] border border-border bg-card shadow-card';
const BAR_PX = 42;

const dayName = (day: string, ahead: number, width: 'long' | 'narrow') => {
  const at = new Date(`${day}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + ahead);
  return new Intl.DateTimeFormat('pt-BR', { weekday: width, timeZone: 'UTC' }).format(at);
};

function Kpis({ stats }: { stats: CardStats }) {
  const items = [
    [String(stats.total), stats.total === 1 ? 'card' : 'cards'],
    [String(stats.mature), stats.mature === 1 ? 'maduro' : 'maduros'],
    [stats.retention === null ? '—' : `${stats.retention}%`, 'acerto 30d'],
  ] as const;
  return (
    <div>
      <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0">
        {items.map(([value, label]) => (
          <li key={label} className="rounded-xl border border-border bg-card p-2.5">
            <b className="block font-read text-[22px] leading-[1.1] font-medium">{value}</b>{' '}
            <span className="font-mono text-[10.5px] text-muted-foreground">{label}</span>
          </li>
        ))}
      </ul>
      {stats.retention === null && (
        <p className="m-0 mt-2.5 text-[13px] text-muted-foreground">
          O acerto aparece quando um card voltar pela segunda vez.
        </p>
      )}
    </div>
  );
}

function Bar({ count, max, first }: { count: number; max: number; first: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useCssVar(ref, '--bar', `${Math.max(4, Math.round((count / Math.max(1, max)) * BAR_PX))}px`);
  return (
    <i
      ref={ref}
      className={cn(
        'h-(--bar) w-full rounded-t-[3px] rounded-b-[1px]',
        first ? 'bg-primary' : 'bg-muted-foreground/40',
      )}
    />
  );
}

function Forecast({ day, counts }: { day: string; counts: readonly number[] }) {
  const max = Math.max(...counts);
  return (
    <section className={cn(BOX, 'p-4')} aria-labelledby="proximos-dias">
      <h2 id="proximos-dias" className="m-0 font-sans text-sm font-bold">
        Próximos 7 dias
      </h2>
      <ul className="m-0 mt-3 flex list-none items-end gap-1.5 p-0 font-mono text-[10px] text-muted-foreground">
        {counts.map((count, ahead) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a posição é o dia
          <li key={ahead} className="flex flex-1 flex-col items-center gap-1">
            <span className="sr-only">
              {ahead === 0 ? 'hoje' : dayName(day, ahead, 'long')}: {plural(count, 'card', 'cards')}
            </span>
            <span aria-hidden="true">{count}</span>
            <Bar count={count} max={max} first={ahead === 0} />
            <span aria-hidden="true">{ahead === 0 ? 'hoje' : dayName(day, ahead, 'narrow')}</span>
          </li>
        ))}
      </ul>
      <p className="m-0 mt-2.5 text-[13px] text-muted-foreground">
        Só cards já agendados. Os novos não entram na conta.
      </p>
    </section>
  );
}

// "Para hoje, por texto" (D16): tocar põe a revisão no escopo do texto e leva o foco até ela.
function ByText({ texts, queueFor, reviewId }: { texts: readonly DeckText[]; queueFor: CountFor; reviewId: string }) {
  const navigate = useNavigate();
  const [all, setAll] = useState(false);
  const sixth = useRef<HTMLButtonElement>(null);
  const rows = texts
    .map((text) => ({ text, count: queueFor([text.textId]).cards.length }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.text.number - b.text.number);
  useEffect(() => {
    if (all) sixth.current?.focus();
  }, [all]);
  if (rows.length === 0) return null;
  const choose = async (number: number) => {
    await navigate({ to: '/cards', search: scopeParams({ kind: 'texts', numbers: [number] }), replace: true });
    document.getElementById(reviewId)?.focus();
  };
  return (
    <section aria-label="Para hoje, por texto">
      <SectionLabel className="mt-1 mb-2.5">Para hoje, por texto</SectionLabel>
      <ul className="m-0 grid list-none gap-1.5 p-0">
        {(all ? rows : rows.slice(0, TEXTS_SHOWN)).map(({ text, count }, index) => (
          <li key={text.textId} className="min-w-0">
            <button
              ref={index === TEXTS_SHOWN ? sixth : undefined}
              type="button"
              className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 text-left"
              onClick={() => void choose(text.number)}
            >
              <span className="font-mono text-[11.5px] font-semibold text-muted-foreground">
                {String(text.number).padStart(3, '0')}
              </span>{' '}
              <span className="min-w-0 flex-1 truncate font-read text-[15px] font-medium">{text.title}</span>{' '}
              <span className="font-mono text-xs font-semibold">
                {count}
                <span className="sr-only"> {count === 1 ? 'card' : 'cards'}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!all && rows.length > TEXTS_SHOWN && (
        <Button variant="ghost" className="mt-1.5 min-h-11 w-full" onClick={() => setAll(true)}>
          Ver todos os {rows.length} textos
        </Button>
      )}
    </section>
  );
}

export function NumbersPanel({
  pool,
  today,
  texts,
  queueFor,
  reviewId,
}: {
  pool: readonly DeckCard[];
  today: DayWindow;
  texts: readonly DeckText[];
  queueFor: CountFor;
  reviewId: string;
}) {
  // Relidos a cada entrada, como o baralho; a tela não espera por eles.
  const stats = useQuery({
    queryKey: cardEntityKeys.stats,
    queryFn: () => getCardStats(),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  return (
    <>
      {stats.data ? (
        <>
          <Kpis stats={stats.data} />
          {/* "Hoje" sai do baralho: não discorda da contagem da revisão com resposta ainda no aparelho. */}
          <Forecast day={today.day} counts={[scheduledToday(pool, today), ...stats.data.nextDays]} />
        </>
      ) : stats.isError && !stats.isFetching ? (
        <NumbersError onRetry={() => void stats.refetch()} />
      ) : (
        <SkeletonStatus label="Carregando os números">
          <SkeletonBlock size="h-16" />
          <SkeletonBlock size="h-32" />
        </SkeletonStatus>
      )}
      <ByText texts={texts} queueFor={queueFor} reviewId={reviewId} />
    </>
  );
}
