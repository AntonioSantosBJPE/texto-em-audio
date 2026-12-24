import { cn } from '@/shared/lib/utils';
import { AXIS_TEXT, AxisX } from './axis';
import { ChartFrame, type ChartTip } from './chart-frame';
import { COUNT_STEPS, niceTop } from './scale';

export type BarColumn = {
  key: string;
  label: string;
  value: number;
  // `hit` e `miss` são a meta batida e não batida; `neutral`, a contagem que não tem meta.
  tone: 'hit' | 'miss' | 'neutral';
  tip: ChartTip;
  // Com meta, a linha dela acompanha as colunas em degraus.
  goal?: number | undefined;
};

const TONE = {
  hit: 'fill-primary',
  miss: 'fill-[color-mix(in_oklab,var(--muted-foreground)_55%,var(--card))]',
  neutral: 'fill-[color-mix(in_oklab,var(--foreground)_55%,var(--card))]',
} as const;

// Coluna vazia continua com alvo de toque; barra com valor pequeno continua visível.
const MIN_BAR = 2;
const GAP = 0.18;

// Trechos seguidos de mesma meta, cada um uma linha; entre dois, o degrau.
function goalRuns(columns: readonly BarColumn[]) {
  const runs: { goal: number; from: number; to: number }[] = [];
  columns.forEach(({ goal }, index) => {
    if (goal === undefined) return;
    const last = runs.at(-1);
    if (last && last.goal === goal && last.to === index) last.to = index + 1;
    else runs.push({ goal, from: index, to: index + 1 });
  });
  return runs;
}

export function BarChart({
  label,
  columns,
  format,
  steps = COUNT_STEPS,
  goalLabel = 'meta',
  height = 'h-[150px]',
}: {
  label: string;
  columns: readonly BarColumn[];
  // O valor no eixo e no rótulo da meta.
  format: (value: number) => string;
  steps?: readonly number[] | undefined;
  goalLabel?: string | undefined;
  height?: string | undefined;
}) {
  const count = columns.length;
  const runs = goalRuns(columns);
  const hasGoal = runs.length > 0;
  // Com meta, sobra espaço acima da linha mesmo que ninguém a tenha passado.
  const top = niceTop(
    Math.max(0, ...columns.map((column) => column.value), ...runs.map((run) => run.goal * 1.5)),
    steps,
  );
  const y = (value: number) => (1 - value / top) * 100;
  const x = (index: number) => (index / count) * 100;
  const first = runs[0]?.goal;
  const current = runs.at(-1)?.goal;
  const ticks = hasGoal ? [0, top] : [0, top / 2, top];
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] pt-1.5">
      <svg aria-hidden="true" className={cn('w-11 overflow-visible', height)}>
        {ticks.map((tick) => (
          <text key={tick} x="0" y={`${y(tick)}%`} dy="4" className={AXIS_TEXT}>
            {tick === 0 ? '0' : format(tick)}
          </text>
        ))}
        {first !== undefined && first !== current && (
          <text x="0" y={`${y(first)}%`} dy="4" className={cn(AXIS_TEXT, 'fill-foreground font-semibold')}>
            {format(first)}
          </text>
        )}
      </svg>
      <ChartFrame
        label={label}
        count={count}
        tip={(index) => (columns[index] as BarColumn).tip}
        anchor={(index) => ({ x: (index + 0.5) / count, y: (columns[index] as BarColumn).value / top })}
        table={{
          caption: label,
          headers: ['Quando', 'Valor'],
          rows: columns.map(({ key, tip }) => ({ key, cells: [tip.title, tip.text] })),
        }}
      >
        {(active) => (
          <svg aria-hidden="true" className={cn('block w-full overflow-visible', height)}>
            {ticks.map((tick) => (
              <line key={tick} x1="0" x2="100%" y1={`${y(tick)}%`} y2={`${y(tick)}%`} className="stroke-border" />
            ))}
            {columns.map((column, index) => {
              const size = column.value > 0 ? Math.max(MIN_BAR, (column.value / top) * 100) : 0;
              return (
                <g key={column.key} data-index={index} data-active={active === index || undefined}>
                  <rect x={`${x(index)}%`} y="0" width={`${100 / count}%`} height="100%" fill="transparent" />
                  {size > 0 && (
                    <rect
                      data-bar={column.tone}
                      x={`${x(index + GAP / 2)}%`}
                      y={`${100 - size}%`}
                      width={`${x(1 - GAP)}%`}
                      height={`${size}%`}
                      rx="2"
                      className={TONE[column.tone]}
                    />
                  )}
                  {active === index && (
                    <rect
                      x={`${x(index)}%`}
                      y={`${100 - size}%`}
                      width={`${100 / count}%`}
                      height={`${size}%`}
                      rx="3"
                      fill="none"
                      strokeWidth="2"
                      className="stroke-foreground"
                    />
                  )}
                </g>
              );
            })}
            {runs.map((run, index) => {
              const before = runs[index - 1];
              return (
                <g
                  key={run.from}
                  data-goal={run.goal}
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                  className="pointer-events-none stroke-foreground/60"
                >
                  <line x1={`${x(run.from)}%`} x2={`${x(run.to)}%`} y1={`${y(run.goal)}%`} y2={`${y(run.goal)}%`} />
                  {before && before.to === run.from && (
                    <line
                      x1={`${x(run.from)}%`}
                      x2={`${x(run.from)}%`}
                      y1={`${y(before.goal)}%`}
                      y2={`${y(run.goal)}%`}
                    />
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </ChartFrame>
      {/* Fora do desenho, para o rótulo nunca cobrir uma barra. Sem meta, a folga é a do último rótulo de baixo. */}
      {current !== undefined ? (
        <svg aria-hidden="true" className={cn('ml-1.5 w-11 overflow-visible', height)}>
          <text x="0" y={`${y(current)}%`} dy="-1" className={cn(AXIS_TEXT, 'fill-foreground font-semibold')}>
            {goalLabel}
          </text>
          <text x="0" y={`${y(current)}%`} dy="11" className={cn(AXIS_TEXT, 'fill-foreground font-semibold')}>
            {format(current)}
          </text>
        </svg>
      ) : (
        <span className="w-3.5" />
      )}
      <div className="col-start-2">
        <AxisX labels={columns} position={(index) => (index + 0.5) / count} />
      </div>
    </div>
  );
}
