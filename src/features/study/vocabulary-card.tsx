import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import type { VocabularyCount } from '@/domain/words/count';
import { StatusBar } from '@/shared/components/status-bar';
import { plural, pluralWord } from '@/shared/lib/labels';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

const LEGEND = [
  { key: 'known', one: 'conhecida', many: 'conhecidas', dot: 'bg-foreground', fill: 'fill-foreground' },
  { key: 'learning', one: 'aprendendo', many: 'aprendendo', dot: 'bg-phase-praticar', fill: 'fill-phase-praticar' },
  { key: 'new', one: 'nova', many: 'novas', dot: 'bg-phase-desvendar', fill: 'fill-phase-desvendar' },
] as const;

export function VocabularyCard({ textId, count }: { textId: string; count: VocabularyCount }) {
  return (
    <div className="rounded-[14px] border border-border bg-card p-4 shadow-card">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-read text-[40px] leading-none font-medium tracking-[-0.02em]">
          {count.percent === null ? '—' : `${count.percent}%`}
          <span className="ml-1.5 font-sans text-[13px] tracking-normal text-muted-foreground">conhecidas</span>
        </p>
        <span className="font-mono text-xs text-muted-foreground">{plural(count.total, 'palavra', 'palavras')}</span>
      </div>
      <StatusBar
        className="my-2.5"
        total={count.total}
        segments={LEGEND.map(({ key, fill }) => ({ key, value: count[key], className: fill }))}
      />
      <ul className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] text-muted-foreground">
        {LEGEND.map(({ key, one, many, dot }) => (
          <li key={key} className="flex items-center gap-1.5">
            <i aria-hidden className={cn('size-2.5 rounded-[2px]', dot)} />
            <b className="font-mono text-foreground">{count[key]}</b> {pluralWord(count[key], one, many)}
          </li>
        ))}
        <li>
          <b className="font-mono text-foreground">{count.ignored}</b>{' '}
          {pluralWord(count.ignored, 'ignorada', 'ignoradas')} (fora da conta)
        </li>
      </ul>
      {count.new > 0 && (
        <Link
          to="/textos/$textId/vocabulario"
          params={{ textId }}
          className={cn(buttonVariants({ variant: 'outline' }), 'mt-3.5 h-auto min-h-11 w-full justify-between')}
        >
          <span>{plural(count.new, 'nova', 'novas')} · revisar triagem</span>
          <ArrowRight aria-hidden />
        </Link>
      )}
    </div>
  );
}
