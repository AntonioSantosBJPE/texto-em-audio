import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { type ProgressFilters, parseProgressSearch, progressSearchParams } from '@/domain/progress/search';
import { summarize } from '@/domain/progress/summary';
import { preloadScreens } from '@/shared/lib/route-chunks';
import { cn } from '@/shared/lib/utils';
import { ExtrasSlot } from './extras-slot';
import { dayRange } from './format';
import { PeriodToggle, TagChips } from './progress-filters';
import { ProgressNumbers, TagBand } from './progress-numbers';
import { NoProgressYet, ProgressFailure, ProgressSkeleton, ProgressTitle, StaleNotice } from './progress-states';
import { progressQueryOptions } from './queries';
import { StudyDays } from './study-days';
import { StudyTime } from './study-time';
import { TextsByPhase } from './texts-by-phase';
import { useRefreshProgress } from './use-refresh-progress';

export function ProgressPage() {
  const filters = parseProgressSearch(useSearch({ strict: false }) as Record<string, unknown>);
  const navigate = useNavigate();
  const change = useCallback(
    (next: ProgressFilters) =>
      void navigate({ to: '/progresso', search: progressSearchParams(next), replace: true, resetScroll: false }),
    [navigate],
  );
  useRefreshProgress();
  // Conquistas não está no menu, então o app não a adianta: sem o pedaço dela, abri-la sem rede recarregaria a página.
  useEffect(() => preloadScreens(['/conquistas']), []);

  const query = useQuery(progressQueryOptions(filters.tag));
  // D20: os números de antes ficam até os novos chegarem, também quando a nova tag falha.
  const [shown, setShown] = useState(query.data);
  if (query.data !== undefined && query.data !== shown) setShown(query.data);
  const data = query.data ?? shown;

  // Tag que não existe: o servidor devolve o Geral, e a URL acompanha.
  const unknownTag = filters.tag !== null && query.data !== undefined && query.data.tag === null;
  const { period, grouping } = filters;
  useEffect(() => {
    if (unknownTag) change({ period, grouping, tag: null });
  }, [unknownTag, period, grouping, change]);

  if (data === undefined) {
    return query.isError ? <ProgressFailure onRetry={() => query.refetch()} /> : <ProgressSkeleton />;
  }
  const summary = summarize(data, filters.period, filters.grouping);
  const tagged = data.tag !== null;
  const loading = query.data === undefined && !query.isError;

  if (!data.hasActivity) {
    return (
      <div className="grid gap-3.5">
        <ProgressTitle />
        <NoProgressYet />
        <StaleNotice failed={query.isError} onRetry={() => query.refetch()} />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 desk:gap-3.5">
      <ProgressTitle subtitle={dayRange(summary.start, summary.end)}>
        <div className="max-desk:w-full">
          <PeriodToggle period={filters.period} onPeriod={(next) => change({ ...filters, period: next })} />
        </div>
      </ProgressTitle>
      <TagChips tags={data.tags} selected={filters.tag} onTag={(tag) => change({ ...filters, tag })} />
      <div
        data-stale={loading || undefined}
        aria-busy={loading}
        // Só esmaece se a resposta demorar.
        className={cn(
          'grid grid-cols-[minmax(0,1fr)] gap-2.5 desk:gap-3.5',
          loading && 'opacity-60 transition-opacity delay-300',
        )}
      >
        {tagged && <TagBand data={data} summary={summary} />}
        <ProgressNumbers summary={summary} />
        <StudyDays summary={summary} tagged={tagged} />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 desk:grid-cols-2 desk:gap-3.5">
          <StudyTime
            summary={summary}
            tagged={tagged}
            all={filters.period === 'tudo'}
            onGrouping={(next) => change({ ...filters, grouping: next })}
          />
          <TextsByPhase texts={data.texts} />
          <ExtrasSlot summary={summary} tagged={tagged} />
        </div>
      </div>
      <StaleNotice failed={query.isError} onRetry={() => query.refetch()} />
    </div>
  );
}
