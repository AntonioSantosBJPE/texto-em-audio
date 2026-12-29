import { Link, useRouter } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

export const HARD_COLUMN = 'mx-auto w-full max-w-[680px]';

export function HardHeader() {
  return (
    <>
      <Link
        to="/cards"
        className={cn(
          buttonVariants({ variant: 'ghost' }),
          '-ml-2.5 mb-1 min-h-11 pr-2.5 pl-1.5 text-muted-foreground',
        )}
      >
        <ChevronLeft aria-hidden="true" />
        Cards
      </Link>
      {/* Recebe o foco quando a frase de onde se saiu não está mais na lista. */}
      <h1 data-title tabIndex={-1} className="t-page mb-2">
        Frases difíceis
      </h1>
    </>
  );
}

export function HardSkeleton() {
  return (
    <div className={HARD_COLUMN}>
      <HardHeader />
      <SkeletonStatus label="Carregando as frases difíceis">
        <div className="mt-4 grid gap-2.5">
          {['a', 'b', 'c'].map((key) => (
            <div key={key} aria-hidden="true" className="rounded-[14px] border border-border bg-card p-4 shadow-card">
              <SkeletonBlock size="h-5 w-[88%]" />
              <SkeletonBlock size="h-3 w-2/5" />
              <SkeletonBlock size="h-3 w-[70%]" />
              <SkeletonBlock size="mb-0! h-11 w-full" />
            </div>
          ))}
        </div>
      </SkeletonStatus>
    </div>
  );
}

export function HardError() {
  const router = useRouter();
  return (
    <div className={HARD_COLUMN}>
      <LoadFailure heading="Não foi possível carregar as frases difíceis." onRetry={() => router.invalidate()}>
        <div>
          <HardHeader />
        </div>
      </LoadFailure>
    </div>
  );
}
