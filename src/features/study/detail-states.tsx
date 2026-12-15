import { Link, useRouter } from '@tanstack/react-router';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

// Enquanto o texto não chega: o formato da tela, nunca uma página vazia.
export function DetailSkeleton() {
  return (
    <SkeletonStatus label="Carregando o texto">
      <SkeletonBlock size="h-4 w-2/5" />
      <SkeletonBlock size="h-[34px] w-4/5" />
      <SkeletonBlock size="h-[150px] w-full" />
      <SkeletonBlock size="h-[60px] w-full" />
    </SkeletonStatus>
  );
}

export function DetailNotFound() {
  return (
    <div className="grid justify-items-center gap-2 px-2 py-[26px] text-center">
      <h1 className="font-read text-xl leading-tight font-medium">Texto não encontrado</h1>
      <p className="text-[13px] text-muted-foreground">Ele pode ter sido apagado.</p>
      <Link to="/textos" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'max-desk:min-h-11')}>
        Voltar para Textos
      </Link>
    </div>
  );
}

export function DetailError() {
  const router = useRouter();
  return <LoadFailure heading="Não foi possível carregar o texto" onRetry={() => void router.invalidate()} />;
}
