import { useRouter } from '@tanstack/react-router';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';

// Fora da tela para estarem no pedaço inicial: aparecem com a rede fora e enquanto o código da tela não chega.

export function OuvirSkeleton() {
  return (
    <div aria-busy="true">
      <h1 className="t-page">Ouvir</h1>
      <SkeletonStatus label="Carregando os textos">
        <SkeletonBlock size="h-14 w-full" />
        <SkeletonBlock size="h-10 w-2/5" />
        <SkeletonBlock size="h-[60px] w-full" />
        <SkeletonBlock size="h-[60px] w-full" />
      </SkeletonStatus>
    </div>
  );
}

export function OuvirError() {
  const router = useRouter();
  return (
    <LoadFailure heading="Não foi possível carregar os textos" onRetry={() => void router.invalidate()}>
      <h1 className="t-page">Ouvir</h1>
    </LoadFailure>
  );
}
