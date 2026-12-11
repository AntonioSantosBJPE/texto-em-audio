import { Link, useRouter } from '@tanstack/react-router';
import { LoadFailure } from '@/shared/components/load-failure';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

function Block({ h, w = '100%' }: { h: number; w?: string }) {
  return <i className="mb-2.5 block rounded-lg bg-muted" style={{ height: h, width: w }} />;
}

// Enquanto o texto não chega: o formato da tela, nunca uma página vazia.
export function DetailSkeleton() {
  return (
    <div role="status" aria-label="Carregando o texto" aria-busy="true" className="grid content-start">
      <Block h={16} w="40%" />
      <Block h={34} w="80%" />
      <Block h={150} />
      <Block h={60} />
    </div>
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
