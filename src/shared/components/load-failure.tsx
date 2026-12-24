import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { RetryButton } from '@/shared/components/retry-button';
import { retryKeepingFocus } from '@/shared/lib/retry-focus';

export function LoadFailure({
  heading,
  onRetry,
  children,
  actions,
}: {
  heading: string;
  // Devolvendo a promessa da nova tentativa, o foco espera por ela.
  onRetry: () => unknown;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="grid gap-[18px]">
      {children}
      <div
        role="alert"
        className="grid justify-items-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-border p-[22px] text-center"
      >
        <b className="font-read text-lg font-medium">{heading}</b>
        <p className="text-[13px] text-muted-foreground">Confira a conexão e tente de novo.</p>
        <RetryButton
          className="max-desk:h-11"
          data-retry="load"
          onClick={(event) => void retryKeepingFocus(event.currentTarget, onRetry, '[data-retry="load"]')}
        />
        {actions}
      </div>
    </div>
  );
}

// Erro de rota sem tela própria; sem isto o roteador mostra a dele, em inglês.
export function RouteError() {
  const router = useRouter();
  return <LoadFailure heading="Não foi possível carregar a página" onRetry={() => router.invalidate()} />;
}

// Erro da própria casca (a falha da sessão fica dentro dela, no `_authed`): aparece no lugar do app inteiro. Não importa a
// casca: este pedaço vai no JavaScript de toda rota.
export function AppError() {
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <RouteError />
    </main>
  );
}
