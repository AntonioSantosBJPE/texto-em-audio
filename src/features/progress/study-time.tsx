import type { ChosenGrouping, Grouping } from '@/domain/progress/search';
import type { ProgressSummary, TimeColumn } from '@/domain/progress/summary';
import { minutesFromSeconds } from '@/domain/today';
import { BarChart, type BarColumn } from '@/shared/components/chart/bar-chart';
import { cn } from '@/shared/lib/utils';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { dayLong, dayShort, formatStudy, monthLong, monthName } from './format';
import { ASIDE_TEXT, Missing, Panel } from './panel';

const TIME_STEPS = [10, 15, 30, 60, 120, 300, 600, 1200, 3000] as const;
// No celular, 38px desenhados e 44px de toque.
const GROUPING_ITEM =
  'relative after:absolute after:inset-x-0 after:-inset-y-[3px] desk:after:hidden py-1 text-[11.5px] max-desk:min-h-[38px]';

function column(item: TimeColumn, grouping: Grouping): BarColumn {
  const study = item.seconds > 0 ? formatStudy(minutesFromSeconds(item.seconds)) : 'sem estudo';
  const goal =
    item.goalMinutes === null ? '' : item.met ? ' · meta batida' : ` · meta ${formatStudy(item.goalMinutes)}`;
  const title =
    grouping === 'day'
      ? dayLong(item.start)
      : grouping === 'week'
        ? `semana de ${dayShort(item.start)} a ${dayShort(item.end)}`
        : monthLong(item.start);
  const month = monthName(item.start);
  const label = grouping !== 'month' ? dayShort(item.start) : month === 'jan' ? `jan ${item.start.slice(2, 4)}` : month;
  return {
    key: item.start,
    label,
    value: item.seconds / 60,
    tone: item.met === false ? 'miss' : 'hit',
    goal: item.goalMinutes ?? undefined,
    tip: { title, text: `${study}${goal}` },
  };
}

function Legend({ goal, tagged }: { goal: boolean; tagged: boolean }) {
  if (!goal && !tagged) return null;
  const item = 'inline-flex items-center gap-1.5';
  return (
    <div className={cn('mt-2 flex flex-wrap gap-x-3.5 gap-y-1', ASIDE_TEXT, 'text-[11px]')}>
      {tagged ? (
        <span>sem o tempo de revisão de cards</span>
      ) : (
        <>
          <span className={item}>
            <i aria-hidden="true" className="size-[11px] rounded-[3px] bg-primary" />
            meta batida
          </span>
          <span className={item}>
            <i
              aria-hidden="true"
              className="size-[11px] rounded-[3px] bg-[color-mix(in_oklab,var(--muted-foreground)_55%,var(--card))]"
            />
            abaixo
          </span>
          <span className={item}>
            <i aria-hidden="true" className="w-4 border-t-2 border-dashed border-foreground" />
            meta do dia
          </span>
        </>
      )}
    </div>
  );
}

export function StudyTime({
  summary,
  tagged,
  all,
  onGrouping,
}: {
  summary: ProgressSummary;
  tagged: boolean;
  // "Tudo" agrupa sozinho: sem escolha (D9).
  all: boolean;
  onGrouping: (grouping: ChosenGrouping) => void;
}) {
  const { grouping, columns } = summary.time;
  const empty = columns.every((item) => item.seconds === 0);
  return (
    <Panel
      title="Tempo de estudo"
      aside={
        all ? (
          <span className={ASIDE_TEXT}>{grouping === 'month' ? 'por mês' : 'por semana'}</span>
        ) : (
          <ToggleGroup
            aria-label="Agrupar por"
            value={[grouping]}
            onValueChange={(next) => {
              const picked = next[0] as ChosenGrouping | undefined;
              if (picked !== undefined) onGrouping(picked);
            }}
          >
            <ToggleGroupItem value="day" className={GROUPING_ITEM}>
              dia
            </ToggleGroupItem>
            <ToggleGroupItem value="week" className={GROUPING_ITEM}>
              semana
            </ToggleGroupItem>
          </ToggleGroup>
        )
      }
    >
      {empty ? (
        <Missing>Nenhum estudo neste período.</Missing>
      ) : (
        <>
          <BarChart
            label="Tempo de estudo"
            columns={columns.map((item) => column(item, grouping))}
            format={formatStudy}
            steps={TIME_STEPS}
          />
          <Legend goal={columns.some((item) => item.goalMinutes !== null)} tagged={tagged} />
        </>
      )}
    </Panel>
  );
}
