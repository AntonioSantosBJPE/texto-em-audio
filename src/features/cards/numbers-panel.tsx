import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useRef } from 'react';
import type { CardStats } from '@/domain/card-stats';
import { type DeckCard, type DeckText, type ReviewFact, scheduledToday } from '@/domain/review-queue';
import { scopeParams } from '@/domain/review-scope';
import type { DayWindow } from '@/domain/today';
import { useFocusRescue } from '@/shared/audio/use-focus-rescue';
import { SectionLabel } from '@/shared/components/section-label';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';
import { numberLabel, plural, pluralWord } from '@/shared/lib/labels';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { Figure } from './figure';
import { FirstFew } from './first-few';
import { NumbersError } from './numbers-error';
import { cardStatsQueryOptions } from './queries';
import type { CountFor } from './scope-options';

const BOX = 'rounded-[14px] border border-border bg-card shadow-card';
const BAR_PX = 42;
const rowId = (text: DeckText) => `por-texto-${text.number}`;

const dayName = (day: string, ahead: number, width: 'long' | 'narrow') => {
  const at = new Date(`${day}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + ahead);
  return new Intl.DateTimeFormat('pt-BR', { weekday: width, timeZone: 'UTC' }).format(at);
};

function Kpis({ stats }: { stats: CardStats }) {
  const items = [
    [String(stats.total), pluralWord(stats.total, 'card', 'cards')],
    [String(stats.mature), pluralWord(stats.mature, 'maduro', 'maduros')],
    [stats.retention === null ? '—' : `${stats.retention}%`, 'acerto 30d'],
  ] as const;
  return (
    <div>
      <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0">
        {items.map(([value, label]) => (
          <Figure key={label} as="li" value={value} label={label} />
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
  const rows = texts
    .map((text) => ({ text, count: queueFor([text.textId]).cards.length }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.text.number - b.text.number);
  if (rows.length === 0) return null;
  const choose = async (number: number) => {
    await navigate({ to: '/cards', search: scopeParams({ kind: 'texts', numbers: [number] }), replace: true });
    document.getElementById(reviewId)?.focus();
  };
  return (
    <section aria-label="Para hoje, por texto">
      <SectionLabel className="mt-1 mb-2.5">Para hoje, por texto</SectionLabel>
      <FirstFew items={rows} idOf={(row) => rowId(row.text)}>
        {(visible) => (
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {visible.map(({ text, count }) => (
              <li key={text.textId} className="min-w-0">
                <button
                  id={rowId(text)}
                  type="button"
                  className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 text-left"
                  onClick={() => void choose(text.number)}
                >
                  <span className="font-mono text-[11.5px] font-semibold text-muted-foreground">
                    {numberLabel(text.number)}
                  </span>{' '}
                  <span className="min-w-0 flex-1 truncate font-read text-[15px] font-medium">{text.title}</span>{' '}
                  <span className="font-mono text-xs font-semibold">
                    {count}
                    <span className="sr-only"> {pluralWord(count, 'card', 'cards')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </FirstFew>
    </section>
  );
}

export function NumbersPanel({
  pool,
  facts,
  today,
  texts,
  queueFor,
  reviewId,
}: {
  pool: readonly DeckCard[];
  facts: readonly ReviewFact[];
  today: DayWindow;
  texts: readonly DeckText[];
  queueFor: CountFor;
  reviewId: string;
}) {
  const stats = useQuery(cardStatsQueryOptions());
  // O "Tentar de novo" some quando os números chegam: o foco que era dele fica na área deles.
  const area = useRef<HTMLElement>(null);
  useFocusRescue(area, stats.data ? 'loaded' : null, () => area.current);
  return (
    <>
      <section ref={area} tabIndex={-1} aria-label="Números" className="grid gap-3.5">
        {stats.data ? (
          <>
            <Kpis stats={stats.data} />
            {/* "Hoje" sai do baralho: não discorda da contagem da revisão com resposta ainda no aparelho. */}
            <Forecast day={today.day} counts={[scheduledToday(pool, facts, today), ...stats.data.nextDays]} />
          </>
        ) : stats.errorUpdateCount > 0 ? (
          // `isError` volta a falso enquanto tenta de novo: a falha fica na tela até os números chegarem.
          <NumbersError retrying={stats.isFetching} onRetry={() => void stats.refetch()} />
        ) : (
          <SkeletonStatus label="Carregando os números">
            <SkeletonBlock size="h-16" />
            <SkeletonBlock size="h-32" />
          </SkeletonStatus>
        )}
      </section>
      <ByText texts={texts} queueFor={queueFor} reviewId={reviewId} />
    </>
  );
}
