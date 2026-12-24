import { RetryButton } from '@/shared/components/retry-button';
import { retryKeepingFocus } from '@/shared/lib/retry-focus';
import { RetryNotice } from './retry-notice';

// Falhou ao tocar a frase (ou o áudio foi apagado): o aviso aparece e o resto da tela continua.
export function PlayFailure({
  missing,
  onRetry,
  className,
}: {
  missing: boolean;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <RetryNotice role="alert" className={className}>
      {missing ? (
        <span>
          <b>Este áudio não existe mais.</b> Envie outro na edição do texto.
        </span>
      ) : (
        <>
          <span>Não foi possível tocar. Confira a conexão.</span>
          <RetryButton
            className="max-desk:min-h-11"
            data-retry="play"
            onClick={(event) =>
              void retryKeepingFocus(event.currentTarget, onRetry, '[data-retry="play"]', { late: true })
            }
          />
        </>
      )}
    </RetryNotice>
  );
}
