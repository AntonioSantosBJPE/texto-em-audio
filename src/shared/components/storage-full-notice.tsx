import { RetryNotice } from '@/shared/components/retry-notice';

// O que não coube no armazenamento do navegador só está na memória da aba. `until` diz o que falta enviar.
export function StorageFullNotice({ until, className }: { until: string; className?: string | undefined }) {
  return (
    <RetryNotice role="status" className={className}>
      <span>O armazenamento do navegador está cheio. Não feche esta aba até {until}.</span>
    </RetryNotice>
  );
}
