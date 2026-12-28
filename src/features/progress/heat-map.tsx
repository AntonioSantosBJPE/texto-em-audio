import { ChartFrame, type ChartTip } from '@/shared/components/chart/chart-frame';
import type { ChartKeys } from '@/shared/components/chart/use-chart-point';
import { cn } from '@/shared/lib/utils';

// Parte da meta: sem estudo, até 1/3, até 2/3, abaixo da meta, meta batida (D6).
export type HeatLevel = 0 | 1 | 2 | 3 | 4;
export type HeatDay = { key: string; level: HeatLevel; tip: ChartTip };

// Coluna é semana (segunda em cima): de lado anda uma semana, na vertical um dia.
const KEYS: ChartKeys = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
const DAY_NAMES = ['seg', '', 'qua', '', 'sex', '', 'dom'];
const WEEKDAYS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

const TONES: Record<HeatLevel, string> = {
  0: 'bg-muted',
  1: 'bg-[color-mix(in_oklab,var(--primary)_24%,var(--muted))]',
  2: 'bg-[color-mix(in_oklab,var(--primary)_44%,var(--muted))]',
  3: 'bg-[color-mix(in_oklab,var(--primary)_66%,var(--muted))]',
  4: 'bg-primary',
};
// A meta batida se distingue também por um ponto, não só pelo tom.
const MARK = "after:absolute after:inset-[34%] after:rounded-full after:bg-primary-foreground after:content-['']";
const LABEL = 'font-mono text-[10px] font-medium text-muted-foreground';

export function HeatMap({
  label,
  months,
  days,
  goalMark,
}: {
  label: string;
  // Um rótulo por semana, vazio quando o mês é o mesmo da anterior.
  months: readonly string[];
  // Semana a semana, de segunda a domingo; os dias que ainda não chegaram faltam no fim.
  days: readonly HeatDay[];
  // Falso com tag: nem ponto nem legenda de meta (D16).
  goalMark: boolean;
}) {
  const weeks = months.map((month, week) => ({ month, week }));
  return (
    <div className="max-w-[390px]">
      <ChartFrame
        label={label}
        count={days.length}
        keys={KEYS}
        tip={(index) => (days[index] as HeatDay).tip}
        anchor={(index) => ({ x: (Math.floor(index / 7) + 0.5) / months.length, y: (7 - (index % 7)) / 8 })}
        table={{
          caption: label,
          headers: ['Dia', 'Estudo'],
          rows: days.map(({ key, tip }) => ({ key, cells: [tip.title, tip.text] })),
        }}
      >
        {(active) => (
          <div
            aria-hidden="true"
            className="grid grid-flow-col grid-cols-[1.5rem] grid-rows-[14px_repeat(7,auto)] auto-cols-[minmax(0,1fr)] items-center gap-[3px] desk:gap-1"
          >
            <span />
            {DAY_NAMES.map((name, row) => (
              <span key={WEEKDAYS[row]} className={LABEL}>
                {name}
              </span>
            ))}
            {weeks.map(({ month, week }) => [
              <span key={`m${week}`} className={cn(LABEL, 'whitespace-nowrap')}>
                {month}
              </span>,
              ...WEEKDAYS.map((weekday, row) => {
                const index = week * 7 + row;
                const day = days[index];
                if (!day) {
                  return (
                    <i
                      key={`${week}-${weekday}`}
                      className="aspect-square rounded-[4px] border border-dashed border-border"
                    />
                  );
                }
                return (
                  <i
                    key={day.key}
                    data-index={index}
                    data-level={day.level}
                    data-active={active === index || undefined}
                    className={cn(
                      'relative aspect-square rounded-[4px] data-active:outline-2 data-active:outline-offset-2 data-active:outline-foreground data-active:outline-solid',
                      TONES[day.level],
                      goalMark && day.level === 4 && MARK,
                    )}
                  />
                );
              }),
            ])}
          </div>
        )}
      </ChartFrame>
      <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono text-[11px] font-medium text-muted-foreground">
        menos
        {([0, 1, 2, 3, 4] as const).map((level) => (
          <i key={level} aria-hidden="true" className={cn('size-[13px] rounded-[4px]', TONES[level])} />
        ))}
        mais
        {goalMark && (
          // O "·" vai junto: quebrando a linha, ele não sobra sozinho no fim.
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span aria-hidden="true">·</span>
            <i
              aria-hidden="true"
              data-mark-legend
              className={cn('relative size-[13px] rounded-[4px] bg-primary', MARK)}
            />
            meta batida
          </span>
        )}
      </div>
    </div>
  );
}
