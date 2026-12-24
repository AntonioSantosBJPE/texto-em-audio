import type { VocabularyCount } from '@/domain/words/count';
import { StatusBar } from '@/shared/components/status-bar';
import { plural, pluralWord } from '@/shared/lib/labels';
import { cn } from '@/shared/lib/utils';

const PARTS = [
  { key: 'known', one: 'conhecida', many: 'conhecidas', color: 'bg-foreground', fill: 'fill-foreground' },
  { key: 'learning', one: 'aprendendo', many: 'aprendendo', color: 'bg-phase-praticar', fill: 'fill-phase-praticar' },
  { key: 'new', one: 'nova', many: 'novas', color: 'bg-phase-desvendar', fill: 'fill-phase-desvendar' },
] as const;

export function VocabularySummary({ counts }: { counts: VocabularyCount }) {
  return (
    <div className="rounded-[14px] border border-border bg-card px-4 py-3.5 shadow-card">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-read text-[40px] leading-none font-medium tracking-[-0.02em]">
          {counts.percent === null ? '—' : `${counts.percent}%`}
          <span className="ml-1.5 font-sans text-[13px] tracking-normal text-muted-foreground">conhecidas</span>
        </p>
        <span className="font-mono text-xs text-muted-foreground">{plural(counts.total, 'palavra', 'palavras')}</span>
      </div>
      <StatusBar
        segments={PARTS.map((part) => ({ key: part.key, value: counts[part.key], className: part.fill }))}
        total={counts.total}
        className="my-2.5"
      />
      <ul className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] text-muted-foreground">
        {PARTS.map((part) => (
          <li key={part.key} className="flex items-center gap-1.5">
            <i aria-hidden className={cn('size-2.5 rounded-[2px]', part.color)} />
            <b className="font-mono text-foreground">{counts[part.key]}</b>{' '}
            {pluralWord(counts[part.key], part.one, part.many)}
          </li>
        ))}
      </ul>
    </div>
  );
}
