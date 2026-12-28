import { Link } from '@tanstack/react-router';
import type { TodayData } from '@/domain/today';
import { SectionLabel } from '@/shared/components/section-label';
import { plural, pluralWord } from '@/shared/lib/labels';
import { useKeepFocus } from '@/shared/lib/use-keep-focus';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

// Spec 4.1, D1 e D2: o mesmo número de "Todos" na aba Cards, e o botão abre a revisão direto.
export function DueCards({ cards: { newCount, reviewCount } }: { cards: NonNullable<TodayData['cards']> }) {
  const total = newCount + reviewCount;
  const detail = [
    newCount > 0 ? plural(newCount, 'novo', 'novos') : null,
    reviewCount > 0 ? plural(reviewCount, 'revisão', 'revisões') : null,
  ]
    .filter((part) => part !== null)
    .join(' · ');
  return (
    <section ref={useKeepFocus()}>
      <SectionLabel className="mt-5 mb-2.5 desk:mt-[22px]">Revisar cards</SectionLabel>
      <div className="flex items-center gap-3.5 rounded-[14px] border border-border bg-card px-3.5 py-3 shadow-card">
        <span className="min-w-11 text-center font-read text-[34px] leading-none font-medium">{total}</span>
        <div className="min-w-0 flex-1">
          <h3 className="m-0 font-read text-[17px] leading-[1.25] font-medium">
            {pluralWord(total, 'card', 'cards')} para hoje
          </h3>
          <p className="m-0 font-mono text-[11.5px] font-medium text-muted-foreground">{detail}</p>
        </div>
        <Link to="/cards/revisar" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
          Revisar
        </Link>
      </div>
    </section>
  );
}
