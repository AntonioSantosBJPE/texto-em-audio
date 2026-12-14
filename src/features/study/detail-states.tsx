import { Link, useRouter } from '@tanstack/react-router';
import { LoadFailure } from '@/shared/components/load-failure';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

// Tamanho por classe, nunca por `style=`: o atributo vindo do HTML do servidor é barrado pela CSP (`style-src 'self'`).
function Block({ size }: { size: string }) {
  return <i className={`mb-2.5 block rounded-lg bg-muted ${size}`} />;
}

// Enquanto o texto não chega: o formato da tela, nunca uma página vazia.
export function DetailSkeleton() {
  return (
    <div role="status" aria-label="Carregando o texto" aria-busy="true" className="grid content-start">
      <Block size="h-4 w-2/5" />
      <Block size="h-[34px] w-4/5" />
      <Block size="h-[150px] w-full" />
      <Block size="h-[60px] w-full" />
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
