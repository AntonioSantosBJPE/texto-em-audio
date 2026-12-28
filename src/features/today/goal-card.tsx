import { Check } from 'lucide-react';
import { type GoalPanel, goalProgress } from '@/domain/today';
import { ProgressBar } from '@/shared/components/progress-bar';
import { plural, pluralWord } from '@/shared/lib/labels';
import { GoalWave } from './goal-wave';
import { GoalWeek } from './goal-week';

// A onda do celular mostra os 14 últimos dias (D3).
const PHONE_DAYS = 14;

function streakText(current: number): string {
  if (current === 0) return 'Bata a meta hoje para começar.';
  return `${pluralWord(current, 'seguido', 'seguidos')} batendo a meta`;
}

// Os minutos do dia contra a meta, a ofensiva, a onda e a semana (spec 3.2, D2 a D4). No celular os blocos se empilham
// numa grade de duas colunas; no computador viram três: minutos, onda e ofensiva.
export function GoalCard({ minutes, goalMinutes, streak, wave, week }: Omit<GoalPanel, 'today'>) {
  const goal = goalProgress(minutes, goalMinutes);
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 gap-y-3 rounded-[14px] border border-border bg-card px-4 py-3.5 shadow-card desk:grid-cols-[minmax(0,180px)_minmax(0,1fr)_auto] desk:items-stretch desk:gap-x-[26px] desk:px-6 desk:py-5">
      <div className="contents desk:flex desk:flex-col desk:justify-end desk:gap-2.5">
        <p className="col-start-1 row-start-1 m-0 font-read text-[34px] leading-none font-medium whitespace-nowrap desk:text-[44px] desk:tracking-[-0.02em]">
          {goal.minutes}
          <span className="ml-1 font-mono text-[13px] font-medium text-muted-foreground desk:text-base">
            / {goal.goal} min
          </span>
        </p>
        <ProgressBar
          value={Math.min(goal.minutes, goal.goal)}
          max={Math.max(1, goal.goal)}
          aria-label="Meta do dia"
          className="col-span-2 row-start-3 h-2 [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-value]:bg-primary"
        />
        <p className="col-start-1 row-start-2 m-0 -mt-1.5 desk:mt-0">
          {goal.done ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold">
              <Check aria-hidden className="size-[15px]" />
              Meta do dia batida
            </span>
          ) : (
            <span className="font-mono text-[11.5px] font-medium text-muted-foreground">
              faltam {goal.remaining} min
            </span>
          )}
        </p>
      </div>
      <div className="col-span-2 row-start-4 min-w-0 desk:col-span-1 desk:col-start-2 desk:row-start-1 desk:self-end">
        <GoalWave days={wave.slice(-PHONE_DAYS)} minutes={minutes} goalMinutes={goalMinutes} className="desk:hidden" />
        <GoalWave days={wave} minutes={minutes} goalMinutes={goalMinutes} className="max-desk:hidden" />
      </div>
      <div className="contents desk:flex desk:flex-col desk:justify-between desk:gap-3 desk:border-l desk:border-border desk:pl-[22px]">
        <div className="col-start-2 row-span-2 row-start-1 grid justify-items-end text-right desk:justify-items-start desk:text-left">
          <p className="m-0 font-read text-[34px] leading-none font-medium whitespace-nowrap desk:text-[44px]">
            {streak.current}{' '}
            <span className="font-mono text-[13px] font-medium text-muted-foreground">
              {pluralWord(streak.current, 'dia', 'dias')}
            </span>
          </p>
          <p className="m-0 mt-[3px] text-[12.5px] leading-[1.35] text-muted-foreground desk:max-w-[190px]">
            {streakText(streak.current)}
          </p>
        </div>
        <div className="col-span-2 row-start-5 flex flex-wrap items-end justify-between gap-2.5 desk:flex-col desk:items-start">
          <GoalWeek week={week} />
          {streak.longest > 0 && (
            <p className="m-0 font-mono text-xs font-medium text-muted-foreground">
              Recorde: {plural(streak.longest, 'dia', 'dias')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
