import { Link, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';
import { Button, buttonVariants } from '@/shared/ui/button';

// Em modo foco a casca não dá margem: os estados fora da tela de estudo trazem a deles.
export function FocusFrame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[640px] px-4 py-6 desk:py-10">{children}</div>;
}

function Block({ size }: { size: string }) {
  return <i className={`mb-2.5 block rounded-lg bg-muted ${size}`} />;
}

// Enquanto o texto não chega: o formato da tela, nunca uma página vazia.
export function UnravelSkeleton() {
  return (
    <FocusFrame>
      <div role="status" aria-label="Carregando o texto" aria-busy="true" className="grid content-start">
        <Block size="h-4 w-2/5" />
        <Block size="h-[84px] w-full" />
        <Block size="h-9 w-1/3" />
        <Block size="h-[60px] w-full" />
      </div>
    </FocusFrame>
  );
}

export function UnravelError() {
  const router = useRouter();
  return (
    <FocusFrame>
      <div
        role="alert"
        className="grid justify-items-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-border p-[22px] text-center"
      >
        <b className="font-read text-lg font-medium">Não foi possível carregar o texto</b>
        <p className="text-[13px] text-muted-foreground">Confira a conexão e tente de novo.</p>
        <Button variant="outline" size="sm" className="max-desk:h-11" onClick={() => void router.invalidate()}>
          Tentar de novo
        </Button>
        <Link to="/textos" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'max-desk:min-h-11')}>
          Voltar para Textos
        </Link>
      </div>
    </FocusFrame>
  );
}
