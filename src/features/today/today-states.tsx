import { Link, useRouter } from '@tanstack/react-router';
import { ChartColumn, SlidersHorizontal, Stamp } from 'lucide-react';
import type { ReactNode } from 'react';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

// No celular o Progresso e os Ajustes não estão na barra de baixo: abrem daqui, no topo da Hoje.
const ICON_LINK = cn(buttonVariants({ variant: 'ghost' }), 'size-11 p-0');

// `dot` é o ponto de carimbo novo, que chega à parte.
export function TodayTitle({ className, dot }: { className?: string | undefined; dot?: ReactNode }) {
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <h1 className="t-page">Hoje</h1>
      <div className="flex desk:hidden">
        <Link to="/conquistas" state={{ achievementsFrom: 'hoje' }} className={cn(ICON_LINK, 'relative')}>
          <Stamp aria-hidden className="size-5" />
          <span className="sr-only">Conquistas</span>
          {dot}
        </Link>
        <Link to="/progresso" aria-label="Progresso" className={ICON_LINK}>
          <ChartColumn aria-hidden className="size-5" />
        </Link>
        <Link to="/ajustes" aria-label="Ajustes" className={ICON_LINK}>
          <SlidersHorizontal aria-hidden className="size-5" />
        </Link>
      </div>
    </div>
  );
}

// O esqueleto no formato da tela: a meta, o destaque e a revisão, e as linhas de "Outros" (ao lado no computador).
export function TodaySkeleton() {
  return (
    <div aria-busy="true">
      <TodayTitle className="mb-4 desk:mb-[18px]" />
      <SkeletonStatus label="Carregando a Hoje">
        <SkeletonBlock size="h-[260px] w-full md:h-[180px]" />
        {/* A mesma grade da tela: no celular destaque, outros e revisão em fila; no computador, outros ao lado. */}
        <div className="desk:grid desk:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] desk:grid-rows-[auto_1fr] desk:items-start desk:gap-x-7">
          <div className="grid content-start pt-3 desk:col-start-1 desk:row-start-1">
            <SkeletonBlock size="h-3 w-24" />
            <SkeletonBlock size="h-[130px] w-full desk:h-[150px]" />
          </div>
          <div className="grid content-start pt-1 desk:col-start-2 desk:row-span-2 desk:row-start-1 desk:pt-3">
            <SkeletonBlock size="h-3 w-36 max-desk:hidden" />
            <SkeletonBlock size="h-[62px] w-full" />
            <SkeletonBlock size="h-[62px] w-full" />
            <SkeletonBlock size="h-[62px] w-full max-desk:hidden" />
          </div>
          <div className="grid content-start pt-3 desk:col-start-1 desk:row-start-2">
            <SkeletonBlock size="h-3 w-32" />
            <SkeletonBlock size="h-[76px] w-full" />
          </div>
        </div>
      </SkeletonStatus>
    </div>
  );
}

// Primeira leitura que falha: sem dado para manter na tela, a falha com "Tentar de novo".
export function TodayError() {
  const router = useRouter();
  return (
    <LoadFailure heading="Não foi possível carregar" onRetry={() => router.invalidate()}>
      <TodayTitle />
    </LoadFailure>
  );
}
