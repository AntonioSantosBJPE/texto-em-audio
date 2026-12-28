import { useSyncExternalStore } from 'react';
import { RetryNotice } from '@/shared/components/retry-notice';
import { StorageFullNotice, useLasting } from '@/shared/components/storage-full-notice';
import { useReviewQueueState } from '@/shared/review/review-queue';

function subscribe(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

// Respostas ainda no aparelho: avisa sem rede, ou quando esperam há muito (a fila não diz por quê). Com alguma só na
// memória quem fala é o aviso de armazenamento: este sai já, para não aparecer e sumir 2 s depois.
export function WaitingNotice({ className }: { className?: string }) {
  const { pending, stale, unsaved } = useReviewQueueState();
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (pending === 0 || unsaved > 0 || (online && !stale)) return null;
  const sentence =
    pending === 1
      ? '1 resposta será enviada quando a rede voltar.'
      : `${pending} respostas serão enviadas quando a rede voltar.`;
  return (
    <RetryNotice role="status" className={className}>
      <span>{online ? sentence : `Sem conexão. ${sentence}`}</span>
    </RetryNotice>
  );
}

// Respostas que não couberam no armazenamento e só estão nesta aba.
export function AnswersStorageNotice({ className }: { className?: string }) {
  const until = useReviewQueueState().unsaved > 0 ? 'as respostas serem enviadas' : null;
  return <StorageFullNotice until={useLasting(until)} className={className} />;
}
