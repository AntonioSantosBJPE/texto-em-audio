import type { WaveDay } from '@/domain/today';
import { cn } from '@/shared/lib/utils';

// D3: uma barra por dia, hoje no fim. SVG em porcentagem, sem `style` (a CSP o barra), e por isso já sai certo do servidor.
export function GoalWave({
  days,
  goalMinutes,
  minutes,
  className,
}: {
  days: readonly WaveDay[];
  goalMinutes: number;
  minutes: number;
  className?: string;
}) {
  const slot = 100 / days.length;
  // O dobro da meta deixa a linha no meio; um dia muito longo estica a escala.
  const top = Math.max(goalMinutes * 2, ...days.map((day) => day.minutes));
  const hits = days.filter((day) => day.met).length;
  return (
    <div className={className}>
      <svg
        role="img"
        aria-label={`Últimos ${days.length} dias: meta batida em ${hits}. Hoje, ${minutes} de ${goalMinutes} minutos.`}
        width="100%"
        className="block h-14 overflow-visible desk:h-[88px]"
      >
        {days.map((day, index) => {
          // Dia sem estudo fica como um toco: a barra continua contando no eixo.
          const height = Math.max(3, (day.minutes / top) * 100);
          return (
            <rect
              key={day.day}
              data-met={day.met}
              x={`${index * slot + slot * 0.1}%`}
              y={`${100 - height}%`}
              width={`${slot * 0.8}%`}
              height={`${height}%`}
              rx="2"
              className={cn(
                day.met ? 'fill-primary' : 'fill-[color-mix(in_srgb,var(--muted-foreground)_80%,var(--card))]',
                index === days.length - 1 && 'stroke-foreground stroke-[1.5]',
              )}
            />
          );
        })}
        <line
          x1="0"
          x2="100%"
          y1={`${100 - (goalMinutes / top) * 100}%`}
          y2={`${100 - (goalMinutes / top) * 100}%`}
          strokeDasharray="4 3"
          className="stroke-foreground/55 stroke-[1.5]"
        />
      </svg>
      <p className="m-0 mt-1.5 flex justify-between gap-2 font-mono text-[11px] font-medium text-muted-foreground">
        <span>últimos {days.length} dias</span>
        <span>
          <span
            aria-hidden
            className="mr-1.5 inline-block w-4 border-t-[1.5px] border-dashed border-current align-middle"
          />
          meta {goalMinutes} min
        </span>
      </p>
    </div>
  );
}
