import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';

export function CardsSkeleton() {
  return (
    <SkeletonStatus label="Carregando os cards">
      <SkeletonBlock size="h-10 w-32" />
      <SkeletonBlock size="h-[220px] w-full max-w-[520px]" />
    </SkeletonStatus>
  );
}
