import { ACHIEVEMENTS, type Achievement, type AchievementProgress } from '@/domain/achievements';
import { ProgressBar } from '@/shared/components/progress-bar';
import { cn } from '@/shared/lib/utils';
import { CATEGORIES, formatCount, formatStampDay, STAMPS, stampProgress } from './catalog';
import { StampSeal } from './stamp-seal';

export const CATEGORY_BAR = '[&::-moz-progress-bar]:bg-[var(--c)] [&::-webkit-progress-value]:bg-[var(--c)]';

export function StampGrid({
  days,
  progress,
  selected,
  sheet,
  onSelect,
}: {
  // Chave ganha → dia.
  days: ReadonlyMap<string, string>;
  progress: AchievementProgress;
  selected: Achievement['key'] | null;
  // No celular o carimbo abre uma gaveta.
  sheet: boolean;
  onSelect: (key: Achievement['key']) => void;
}) {
  const year = new Date().getFullYear();
  return CATEGORIES.map((category) => {
    const items = ACHIEVEMENTS.filter((item) => item.category === category.id);
    const count = items.filter((item) => days.has(item.key)).length;
    const heading = `carimbos-${category.id}`;
    return (
      <section key={category.id} className={category.color} aria-labelledby={heading}>
        <div className="mt-5 mb-2 flex items-center justify-between font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
          <h2 id={heading} className="m-0 flex items-center gap-[7px] text-[11px] font-semibold">
            <i aria-hidden="true" className="size-[9px] rounded-full bg-[var(--c)]" />
            {category.label}
          </h2>
          <span>
            {count}/{items.length}
          </span>
        </div>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-1.5 p-0">
          {items.map((item) => {
            const day = days.get(item.key);
            const { value, goal } = stampProgress(item, progress);
            return (
              <li key={item.key} className="grid min-w-0">
                <button
                  type="button"
                  data-stamp={item.key}
                  aria-pressed={sheet ? undefined : selected === item.key}
                  aria-haspopup={sheet ? 'dialog' : undefined}
                  onClick={() => onSelect(item.key)}
                  className={cn(
                    'grid min-h-11 min-w-0 cursor-pointer content-start justify-items-center gap-[5px] rounded-xl border border-transparent px-1 pt-2 pb-2.5 text-center text-foreground',
                    !sheet && selected === item.key && 'border-foreground bg-card',
                  )}
                >
                  <StampSeal item={item} earned={day !== undefined} className="size-[70px] desk:size-[84px]" />
                  <b className="text-xs leading-[1.25] font-semibold">{STAMPS[item.key].name}</b>
                  {day === undefined && (
                    <ProgressBar value={value} max={goal} aria-hidden className={cn('h-1 w-14', CATEGORY_BAR)} />
                  )}
                  <small className="font-mono text-[10.5px] font-medium text-muted-foreground">
                    {day === undefined ? `${formatCount(value)}/${formatCount(goal)}` : formatStampDay(day, { year })}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  });
}
