import { useRouter } from '@tanstack/react-router';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';

// O esqueleto no formato da tela: a meta, o destaque e a revisão, e as linhas de "Outros" (ao lado no computador).
export function TodaySkeleton() {
  return (
    <div aria-busy="true">
      <h1 className="t-page mb-4 desk:mb-[18px]">Hoje</h1>
      <SkeletonStatus label="Carregando a Hoje">
        <SkeletonBlock size="h-[84px] w-full" />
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
    <LoadFailure heading="Não foi possível carregar" onRetry={() => void router.invalidate()}>
      <h1 className="t-page">Hoje</h1>
    </LoadFailure>
  );
}
