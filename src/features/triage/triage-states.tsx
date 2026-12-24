import { useRouter } from '@tanstack/react-router';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';

export function TriageSkeleton() {
  return (
    <SkeletonStatus label="Carregando o vocabulário">
      <SkeletonBlock size="h-4 w-2/5" />
      <SkeletonBlock size="h-[34px] w-3/5" />
      <SkeletonBlock size="h-[360px] w-full" />
    </SkeletonStatus>
  );
}

export function TriageError() {
  const router = useRouter();
  return <LoadFailure heading="Não foi possível carregar o vocabulário" onRetry={() => void router.invalidate()} />;
}
