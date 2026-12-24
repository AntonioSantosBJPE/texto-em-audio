import { cn } from '@/shared/lib/utils';
import { AXIS_TEXT, AxisX } from './axis';
import { ChartFrame, type ChartTip } from './chart-frame';
import { COUNT_STEPS, niceTop } from './scale';

export type LinePoint = { key: string; label: string; value: number; tip: ChartTip };

// O eixo não começa no zero: a curva mostra a variação.
function range(values: readonly number[]) {
  const low = Math.min(...values);
  const span = Math.max(1, Math.max(...values) - low);
  const step = niceTop(span, COUNT_STEPS) / 2;
  const bottom = Math.max(0, Math.floor(low / step) * step);
  const top = Math.max(bottom + step, Math.ceil(Math.max(...values) / step) * step);
  return { bottom, top };
}

export function LineChart({
  label,
  points,
  height = 'h-[150px]',
}: {
  label: string;
  points: readonly LinePoint[];
  height?: string | undefined;
}) {
  const count = points.length;
  if (count === 0) return null;
  const { bottom, top } = range(points.map((point) => point.value));
  const x = (index: number) => (count === 1 ? 1 : index / (count - 1));
  const y = (value: number) => (1 - (value - bottom) / (top - bottom)) * 100;
  const last = points[count - 1] as LinePoint;
  // Cada ponto responde pelo vão até a metade dos vizinhos.
  const slot = 1 / Math.max(1, count - 1);
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] pt-1.5">
      <svg aria-hidden="true" className={cn('w-11 overflow-visible', height)}>
        {[bottom, (bottom + top) / 2, top].map((tick) => (
          <text key={tick} x="0" y={`${y(tick)}%`} dy="4" className={AXIS_TEXT}>
            {Math.round(tick)}
          </text>
        ))}
      </svg>
      <ChartFrame
        label={label}
        count={count}
        tip={(index) => (points[index] as LinePoint).tip}
        anchor={(index) => ({ x: x(index), y: 1 - y((points[index] as LinePoint).value) / 100 })}
        table={{
          caption: label,
          headers: ['Quando', 'Valor'],
          rows: points.map(({ key, tip }) => ({ key, cells: [tip.title, tip.text] })),
        }}
      >
        {(active) => {
          const chosen = active === null ? undefined : points[active];
          return (
            <div className={cn('relative', height)}>
              <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
                {[bottom, (bottom + top) / 2, top].map((tick) => (
                  <line key={tick} x1="0" x2="100%" y1={`${y(tick)}%`} y2={`${y(tick)}%`} className="stroke-border" />
                ))}
              </svg>
              {/* A linha precisa de `viewBox` esticado, porque `polyline` não aceita porcentagem. */}
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 size-full overflow-visible"
              >
                <polyline
                  points={points.map((point, index) => `${x(index) * 100},${y(point.value)}`).join(' ')}
                  fill="none"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  className="stroke-phase-dominar"
                />
              </svg>
              <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
                <circle cx={`${x(count - 1) * 100}%`} cy={`${y(last.value)}%`} r="4" className="fill-phase-dominar" />
                {chosen && active !== null && (
                  <>
                    <line
                      x1={`${x(active) * 100}%`}
                      x2={`${x(active) * 100}%`}
                      y1="0"
                      y2="100%"
                      className="stroke-foreground/50"
                    />
                    <circle
                      data-chosen
                      cx={`${x(active) * 100}%`}
                      cy={`${y(chosen.value)}%`}
                      r="6"
                      strokeWidth="2"
                      className="fill-card stroke-foreground"
                    />
                  </>
                )}
                {points.map((point, index) => (
                  <rect
                    key={point.key}
                    data-index={index}
                    x={`${(x(index) - slot / 2) * 100}%`}
                    y="0"
                    width={`${slot * 100}%`}
                    height="100%"
                    fill="transparent"
                  />
                ))}
              </svg>
            </div>
          );
        }}
      </ChartFrame>
      <svg aria-hidden="true" className={cn('ml-2 w-9 overflow-visible', height)}>
        <text x="0" y={`${y(last.value)}%`} dy="4" className={cn(AXIS_TEXT, 'fill-foreground font-semibold')}>
          {last.value}
        </text>
      </svg>
      <div className="col-start-2">
        <AxisX labels={points} position={x} />
      </div>
    </div>
  );
}
