import { Link, useRouter } from '@tanstack/react-router';
import { ChevronLeft, Stamp } from 'lucide-react';
import type { ReactNode } from 'react';
import { useMobileMiniVisible } from '@/shared/audio/use-mini-player-visible';
import { LoadFailure } from '@/shared/components/load-failure';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';
import { retryKeepingFocus } from '@/shared/lib/retry-focus';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

// No celular o Progresso não está na barra de baixo: abre pela Hoje e volta para ela.
export function ProgressTitle({ subtitle, children }: { subtitle?: string | undefined; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3.5">
      <div>
        <Link
          to="/"
          className="-ml-1 flex min-h-11 items-center gap-1 text-[13.5px] font-semibold text-muted-foreground desk:hidden"
        >
          <ChevronLeft aria-hidden className="size-4" />
          Hoje
        </Link>
        <h1 className="t-page">Progresso</h1>
        {subtitle !== undefined && (
          <p className="mt-1.5 font-mono text-xs font-medium text-muted-foreground">{subtitle}</p>
        )}
      </div>
      <Link
        to="/conquistas"
        state={{ achievementsFrom: 'progresso' }}
        className={cn(buttonVariants({ variant: 'outline' }), 'max-desk:h-11 desk:ml-auto')}
      >
        <Stamp aria-hidden className="size-4" />
        Conquistas
      </Link>
      {children}
    </div>
  );
}

// D19: conta sem sessão, escuta nem resposta.
export function NoProgressYet() {
  return (
    <div className="grid justify-items-center gap-3 rounded-[14px] border-[1.5px] border-dashed border-border px-[22px] py-[34px] text-center">
      <b className="max-w-[34ch] font-read text-lg font-medium">
        Seu progresso aparece aqui depois do primeiro estudo.
      </b>
      <Link to="/textos" className={cn(buttonVariants(), 'max-desk:h-11')}>
        Ir para Textos
      </Link>
    </div>
  );
}

export function ProgressSkeleton() {
  return (
    <div className="grid gap-3.5">
      <ProgressTitle>
        {/* O lugar do seletor de período. */}
        <div className="max-desk:w-full">
          <SkeletonBlock size="h-11 w-full desk:h-9 desk:w-[210px]" />
        </div>
      </ProgressTitle>
      <SkeletonStatus label="Carregando o progresso">
        <SkeletonBlock size="h-8 w-full desk:w-[480px]" />
        <div className="grid grid-cols-2 gap-x-2 desk:grid-cols-5 desk:gap-x-2.5">
          {['time', 'listens', 'audio', 'words', 'texts'].map((key) => (
            <SkeletonBlock key={key} size="h-24 w-full max-desk:last:col-span-2 desk:h-[108px]" />
          ))}
        </div>
        <SkeletonBlock size="h-[413px] w-full desk:h-[310px]" />
        <div className="grid gap-x-3.5 desk:grid-cols-2">
          <SkeletonBlock size="h-[268px] w-full" />
          <SkeletonBlock size="h-[268px] w-full" />
        </div>
      </SkeletonStatus>
    </div>
  );
}

// Primeira leitura que falha: sem dado para manter na tela.
export function ProgressFailure({ onRetry }: { onRetry: () => unknown }) {
  return (
    <LoadFailure heading="Não foi possível carregar o progresso" onRetry={onRetry}>
      <ProgressTitle />
    </LoadFailure>
  );
}

export function ProgressError() {
  const router = useRouter();
  return <ProgressFailure onRetry={() => router.invalidate()} />;
}

// D20: a releitura que falha deixa os números de antes e avisa no rodapé, por cima, sem mover a página.
export function StaleNotice({ failed, onRetry }: { failed: boolean; onRetry: () => unknown }) {
  const miniOn = useMobileMiniVisible();
  if (!failed) return null;
  return (
    <div
      className={cn(
        'fixed inset-x-3 z-40 desk:inset-x-auto desk:right-8 desk:bottom-6 desk:w-[380px]',
        miniOn ? 'bottom-[172px]' : 'bottom-[84px]',
      )}
    >
      <RetryNotice role="alert" className="mb-0 bg-card shadow-card">
        <span>Não foi possível carregar</span>
        <RetryButton
          className="max-desk:h-11"
          data-retry="progress"
          onClick={(event) => void retryKeepingFocus(event.currentTarget, onRetry, '[data-retry="progress"]')}
        />
      </RetryNotice>
    </div>
  );
}
