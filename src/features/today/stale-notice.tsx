import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';

// D10: a releitura falhou e a tela segue com o último resultado; o aviso fica no topo, acima da meta.
export function StaleNotice({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <RetryNotice role="alert" className="mb-3.5 bg-card py-2">
      <span>Não foi possível carregar</span>
      <RetryButton className="max-desk:h-11" disabled={retrying} onClick={onRetry} />
    </RetryNotice>
  );
}
