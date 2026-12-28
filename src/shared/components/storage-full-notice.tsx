import { RetryNotice } from '@/shared/components/retry-notice';
import { useAfter } from '@/shared/lib/use-after';

// Só depois de um tempo seguido na memória: quem grava ou envia logo não vê o aviso piscar a cada item.
export const STORAGE_NOTICE_DELAY_MS = 2000;

export function useLasting(until: string | null): string | null {
  return useAfter(until !== null, STORAGE_NOTICE_DELAY_MS) ? until : null;
}

// O que não coube no armazenamento do navegador só está na memória da aba. `until` diz o que falta enviar (`null`: nada).
// A região fica sempre montada: só o texto que entra numa região que já existia é anunciado.
export function StorageFullNotice({ until, className }: { until: string | null; className?: string | undefined }) {
  return (
    <div role="status">
      {until !== null && (
        <RetryNotice className={className}>
          <span>O armazenamento do navegador está cheio. Não feche esta aba até {until}.</span>
        </RetryNotice>
      )}
    </div>
  );
}
