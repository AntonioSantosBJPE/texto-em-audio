import { Check, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import type { CardsFailure } from './use-cards';

// O botão dos cards da frase atual. Enviando, fica desligado sem perder o foco.
export function CardButton({
  inCards,
  busy,
  failure,
  onAdd,
  onRemove,
}: {
  inCards: boolean;
  busy: boolean;
  failure: CardsFailure | null;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const failed = useRef(false);
  // O "Tentar de novo" deu certo e sumiu com o aviso: o foco que era dele vai para o botão.
  useEffect(() => {
    if (failure !== null) failed.current = true;
    else if (failed.current) {
      failed.current = false;
      if (document.activeElement === document.body) button.current?.focus();
    }
  }, [failure]);
  const toggle = inCards ? onRemove : onAdd;
  const Icon = inCards ? Check : Plus;
  return (
    <div className="mt-3.5 grid gap-3">
      <Button
        ref={button}
        type="button"
        variant="outline"
        aria-pressed={inCards}
        aria-busy={busy || undefined}
        aria-disabled={busy || undefined}
        className={cn(
          'justify-self-start max-desk:min-h-11 max-desk:w-full aria-disabled:cursor-progress aria-disabled:opacity-55',
          inCards && 'text-phase-dominar hover:text-phase-dominar',
        )}
        onClick={busy ? undefined : toggle}
      >
        <Icon aria-hidden />
        {inCards ? 'Nos cards' : 'Adicionar aos cards'}
      </Button>
      {failure !== null && (
        <RetryNotice role="status" className="mb-0">
          <span>{failure === 'add' ? 'Não foi possível adicionar.' : 'Não foi possível tirar.'}</span>
          <RetryButton
            variant="ghost"
            className="max-desk:min-h-11"
            aria-disabled={busy || undefined}
            onClick={busy ? undefined : failure === 'add' ? onAdd : onRemove}
          />
        </RetryNotice>
      )}
    </div>
  );
}
