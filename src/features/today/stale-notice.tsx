import { RetryButton } from '@/shared/components/retry-button';

// D10: a releitura falhou e a tela segue com o último resultado; o aviso fica no topo, acima da meta.
export function StaleNotice({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <div
      role="alert"
      className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-destructive/45 bg-card px-3 py-2 text-[13.5px]"
    >
      <span>Não foi possível carregar</span>
      <RetryButton className="max-desk:h-11" disabled={retrying} onClick={onRetry} />
    </div>
  );
}
