import type { ReactNode } from 'react';
import type { Achievement, AchievementProgress } from '@/domain/achievements';
import { ProgressBar } from '@/shared/components/progress-bar';
import { cn } from '@/shared/lib/utils';
import { categoryOf, formatCount, formatStampDay, STAMPS, stampProgress } from './catalog';
import { CATEGORY_BAR } from './stamp-grid';
import { StampSeal } from './stamp-seal';

// O carimbo por extenso, no painel e na gaveta. `title` é o título de cada um dos dois.
export function StampDetail({
  item,
  day,
  progress,
  title,
}: {
  item: Achievement;
  day: string | undefined;
  progress: AchievementProgress;
  title: (name: string, className: string) => ReactNode;
}) {
  const category = categoryOf(item);
  const { name, unit, description } = STAMPS[item.key];
  const { value, goal } = stampProgress(item, progress);
  return (
    <div className={cn('grid justify-items-center text-center', category?.color)}>
      <StampSeal item={item} earned={day !== undefined} ring className="size-[150px]" />
      <span className="mt-2.5 font-mono text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {category?.label}
      </span>
      {title(name, 'm-0 mt-1.5 mb-1 font-read text-[26px] leading-[1.2] font-medium')}
      <div className="font-mono text-xs font-medium text-muted-foreground">
        {day === undefined ? 'ainda não conquistado' : `conquistado em ${formatStampDay(day)}`}
      </div>
      {day === undefined && (
        <div className="w-full">
          <ProgressBar value={value} max={goal} aria-hidden className={cn('mt-4 mb-1.5 h-2', CATEGORY_BAR)} />
          <div className="flex justify-between gap-2 font-mono text-xs font-medium text-muted-foreground">
            <span>
              {formatCount(value)} / {formatCount(goal)} {unit}
            </span>
            <span className="whitespace-nowrap">
              {goal - value === 1 ? 'falta ' : 'faltam '}
              {formatCount(goal - value)}
            </span>
          </div>
        </div>
      )}
      <p className="mt-3.5 text-left text-sm text-muted-foreground">{description}</p>
    </div>
  );
}
