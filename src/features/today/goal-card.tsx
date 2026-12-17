import { Check } from 'lucide-react';
import { goalProgress } from '@/domain/today';
import { ProgressBar } from '@/shared/components/progress-bar';

// Os minutos do dia contra a meta de Ajustes: cartão no celular, faixa no computador (protótipo 1.11).
export function GoalCard({ minutes, goalMinutes }: { minutes: number; goalMinutes: number }) {
  const goal = goalProgress(minutes, goalMinutes);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 rounded-[14px] border border-border bg-card px-4 py-3.5 shadow-card desk:grid-cols-[auto_minmax(0,1fr)_auto] desk:gap-x-[26px] desk:px-6 desk:py-5">
      <p className="m-0 font-read text-[34px] leading-none font-medium desk:text-[44px] desk:tracking-[-0.02em]">
        {goal.minutes}
        <span className="ml-1 font-mono text-[13px] font-medium text-muted-foreground desk:text-base">
          / {goal.goal} min
        </span>
      </p>
      <p className="col-start-2 row-start-1 m-0 desk:col-start-3">
        {goal.done ? (
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold">
            <Check aria-hidden className="size-[15px]" />
            Meta do dia batida
          </span>
        ) : (
          <span className="font-mono text-[11.5px] font-medium text-muted-foreground">faltam {goal.remaining} min</span>
        )}
      </p>
      <ProgressBar
        value={Math.min(goal.minutes, goal.goal)}
        max={Math.max(1, goal.goal)}
        aria-label="Meta do dia"
        className="col-span-2 row-start-2 h-2 [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-value]:bg-primary desk:col-span-1 desk:col-start-2 desk:row-start-1"
      />
    </div>
  );
}
