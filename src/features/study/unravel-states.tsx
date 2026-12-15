import { Link, useRouter } from '@tanstack/react-router';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

// Enquanto o texto não chega: o formato da tela, nunca uma página vazia.
export function UnravelSkeleton() {
  return (
    <FocusFrame>
      <SkeletonStatus label="Carregando o texto">
        <SkeletonBlock size="h-4 w-2/5" />
        <SkeletonBlock size="h-[84px] w-full" />
        <SkeletonBlock size="h-9 w-1/3" />
        <SkeletonBlock size="h-[60px] w-full" />
      </SkeletonStatus>
    </FocusFrame>
  );
}

export function UnravelError() {
  const router = useRouter();
  return (
    <FocusFrame>
      <LoadFailure
        heading="Não foi possível carregar o texto"
        onRetry={() => void router.invalidate()}
        actions={
          <Link to="/textos" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'max-desk:min-h-11')}>
            Voltar para Textos
          </Link>
        }
      />
    </FocusFrame>
  );
}
