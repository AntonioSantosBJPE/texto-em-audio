import { RetryButton } from '@/shared/components/retry-button';

// Só os números falharam: a revisão e o estudo livre seguem na tela.
export function NumbersError({ onRetry, retrying = false }: { onRetry: () => void; retrying?: boolean }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-destructive/45 px-3 py-2 text-[13px]"
    >
      <span>Não foi possível carregar os números.</span>
      {/* Tentando de novo o botão fica, sem perder o foco. */}
      <RetryButton
        className="max-desk:h-11"
        aria-disabled={retrying || undefined}
        onClick={retrying ? undefined : onRetry}
      />
    </div>
  );
}
