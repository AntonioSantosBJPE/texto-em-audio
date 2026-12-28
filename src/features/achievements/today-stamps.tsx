// Os carimbos na Hoje (spec 3.2, D14, D17 e D18): os dois cartões, o ponto do ícone e a janela do carimbo novo. Tudo
// aqui chega à parte, pela rota. Sem dado (lendo ou com erro), nada aparece; com erro depois do dado, fica o último.
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { useEffect } from 'react';
import { ACHIEVEMENTS, type Achievement, lastAchievement, nextAchievement } from '@/domain/achievements';
import { ProgressBar } from '@/shared/components/progress-bar';
import { preloadScreens } from '@/shared/lib/route-chunks';
import { cn } from '@/shared/lib/utils';
import { categoryOf, formatCount, formatStampDay, STAMPS, stampProgress } from './catalog';
import { achievementsQueryOptions } from './queries';
import { CATEGORY_BAR } from './stamp-grid';
import { StampSeal } from './stamp-seal';

export { StampWindow } from './stamp-window';

const CARD = 'min-w-0 rounded-[14px] border border-border bg-card p-3.5 shadow-card';
const LABEL = 'font-mono text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase';

function SeeAll() {
  return (
    <Link
      to="/conquistas"
      state={{ achievementsFrom: 'hoje' }}
      className="-my-1 inline-flex min-h-11 items-center gap-1 rounded-sm text-[13px] font-semibold underline underline-offset-[3px] outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      Ver conquistas
      <ChevronRight aria-hidden className="size-3.5" />
    </Link>
  );
}

// Só no computador: no celular a entrada é o ícone do topo.
export function StampCards() {
  const { data } = useQuery(achievementsQueryOptions());
  // Sem a tela toda na memória, a troca confere a sessão antes e, sem rede, cai na falha em vez de mostrar o que há.
  useEffect(() => preloadScreens(['/conquistas']), []);
  if (!data) return null;
  const last = lastAchievement(data.earned);
  const lastItem = last && ACHIEVEMENTS.find((item) => item.key === last.key);
  const next: Achievement | null = nextAchievement(data.earned, data.progress);
  const goal = next && stampProgress(next, data.progress);
  return (
    <div className="mt-5 grid gap-3 max-desk:hidden">
      {last && lastItem && (
        <section aria-label="Último carimbo" className={cn(CARD, 'flex items-center gap-3.5')}>
          <StampSeal item={lastItem} earned className="size-[76px]" />
          <div className="grid min-w-0 justify-items-start">
            <span className={LABEL}>Último carimbo</span>
            <b className="mt-1 font-read text-base leading-[1.25] font-medium">{STAMPS[lastItem.key].name}</b>
            <span className="font-mono text-[11.5px] text-muted-foreground">{formatStampDay(last.day)}</span>
            <SeeAll />
          </div>
        </section>
      )}
      {next && goal && (
        <section aria-label="Rumo ao próximo carimbo" className={cn(CARD, categoryOf(next)?.color)}>
          <span className={cn(LABEL, 'block')}>Rumo ao próximo carimbo</span>
          <b className="mt-1 block font-read text-base leading-[1.25] font-medium">{STAMPS[next.key].name}</b>
          <ProgressBar
            value={goal.value}
            max={goal.goal}
            aria-label={`Progresso de ${STAMPS[next.key].name}`}
            className={cn('mt-2 mb-1.5 h-1.5 w-full', CATEGORY_BAR)}
          />
          <span className="font-mono text-[11.5px] text-muted-foreground">
            {formatCount(goal.value)} / {formatCount(goal.goal)} {STAMPS[next.key].unit}
          </span>
          {!last && (
            <div>
              <SeeAll />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

// Fica enquanto houver carimbo ainda não mostrado.
export function StampDot() {
  const { data } = useQuery(achievementsQueryOptions());
  if (!data?.earned.some((item) => !item.seen)) return null;
  return (
    <>
      <span
        aria-hidden="true"
        className="absolute top-2 right-2 size-2.5 rounded-full border-2 border-background bg-primary"
      />
      <span className="sr-only">, há carimbo novo</span>
    </>
  );
}
