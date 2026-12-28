import { RetryButton } from '@/shared/components/retry-button';

// Só um bloco da tela falhou (os números, ou o estudo livre): o resto segue.
export function NumbersError({
  onRetry,
  retrying = false,
  message = 'Não foi possível carregar os números.',
}: {
  onRetry: () => void;
  retrying?: boolean;
  message?: string;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-destructive/45 px-3 py-2 text-[13px]"
    >
      <span>{message}</span>
      {/* Tentando de novo o botão fica, sem perder o foco. */}
      <RetryButton
        className="max-desk:h-11"
        aria-disabled={retrying || undefined}
        onClick={retrying ? undefined : onRetry}
      />
    </div>
  );
}
