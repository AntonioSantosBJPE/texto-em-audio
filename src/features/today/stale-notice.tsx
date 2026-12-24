import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { retryKeepingFocus } from '@/shared/lib/retry-focus';

// D10: a releitura falhou e a tela segue com o último resultado; o aviso fica no topo, acima da meta.
export function StaleNotice({ onRetry, retrying }: { onRetry: () => unknown; retrying: boolean }) {
  return (
    <RetryNotice role="alert" className="mb-3.5 bg-card py-2">
      <span>Não foi possível carregar</span>
      {/* `disabled` tiraria o foco do botão durante a tentativa. */}
      <RetryButton
        className="max-desk:h-11 aria-disabled:opacity-50"
        data-retry="stale"
        aria-disabled={retrying || undefined}
        onClick={(event) => {
          if (!retrying) void retryKeepingFocus(event.currentTarget, onRetry, '[data-retry="stale"]');
        }}
      />
    </RetryNotice>
  );
}
