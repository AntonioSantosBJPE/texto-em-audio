import { Check } from 'lucide-react';
import type { WeekDay } from '@/domain/today';
import { cn } from '@/shared/lib/utils';

const DAYS = [
  ['S', 'segunda'],
  ['T', 'terça'],
  ['Q', 'quarta'],
  ['Q', 'quinta'],
  ['S', 'sexta'],
  ['S', 'sábado'],
  ['D', 'domingo'],
] as const;

function stateLabel({ met, when }: WeekDay): string {
  if (when === 'future') return 'ainda por vir';
  if (when === 'today') return met ? 'hoje, meta batida' : 'hoje, meta por bater';
  return met ? 'meta batida' : 'meta não batida';
}

// Traço do dia perdido e ponto de hoje: a forma diz o estado, a cor só reforça (D4).
const MARK = {
  missed: "after:h-0.5 after:w-[9px] after:rounded-sm after:bg-muted-foreground after:content-['']",
  today: "after:size-1.5 after:rounded-full after:bg-foreground after:content-['']",
};

// D4: de segunda a domingo da semana atual.
export function GoalWeek({ week }: { week: readonly WeekDay[] }) {
  const label = week.map((day, index) => `${DAYS[index]?.[1]}: ${stateLabel(day)}`).join('; ');
  return (
    <div role="img" aria-label={`Esta semana. ${label}.`} className="grid grid-cols-[repeat(7,26px)] gap-[5px]">
      {week.map((day, index) => (
        <span
          key={day.day}
          className="grid justify-items-center gap-[3px] font-mono text-[10.5px] font-medium text-muted-foreground"
        >
          <i
            data-state={stateLabel(day)}
            className={cn(
              'grid size-[26px] place-items-center rounded-[7px] border-[1.5px] border-[color-mix(in_srgb,var(--muted-foreground)_80%,var(--card))]',
              day.met && 'border-primary bg-primary text-primary-foreground',
              !day.met && day.when === 'past' && MARK.missed,
              !day.met && day.when === 'today' && MARK.today,
              day.when === 'future' && 'border-dashed border-border',
              day.when === 'today' && 'outline-2 outline-offset-[1.5px] outline-foreground outline-solid',
            )}
          >
            {day.met && <Check aria-hidden className="size-[15px] stroke-3" />}
          </i>
          {DAYS[index]?.[0]}
        </span>
      ))}
    </div>
  );
}
