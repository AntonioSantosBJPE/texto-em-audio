import { labelled } from './scale';

export const AXIS_TEXT = 'fill-muted-foreground font-mono text-[10.5px] font-medium';
const MOST_LABELS = 4;

// Os rótulos de baixo, no mesmo vão do desenho. `position` é a fração da largura onde está o ponto.
export function AxisX({
  labels,
  position,
}: {
  labels: readonly { key: string; label: string }[];
  position: (index: number) => number;
}) {
  return (
    <svg aria-hidden="true" className="mt-1 block h-4 w-full overflow-visible">
      {labels.map(({ key, label }, index) =>
        labelled(index, labels.length, MOST_LABELS) ? (
          <text key={key} x={`${position(index) * 100}%`} y="11" textAnchor="middle" className={AXIS_TEXT}>
            {label}
          </text>
        ) : null,
      )}
    </svg>
  );
}
