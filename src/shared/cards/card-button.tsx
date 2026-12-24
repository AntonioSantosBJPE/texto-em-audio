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
  compact = false,
  describedBy,
}: {
  inCards: boolean;
  busy: boolean;
  failure: CardsFailure | null;
  onAdd: () => void;
  onRemove: () => void;
  // Numa lista de frases: "Cards" ao lado do resto, sem ocupar a largura.
  compact?: boolean;
  // Numa lista, o ID da frase de que o botão é.
  describedBy?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const retryFocused = useRef(false);
  // O "Tentar de novo" sumiu com o foco nele (deu certo, ou a pessoa passou a uma frase sem falha): o foco vai para o botão.
  useEffect(() => {
    if (failure !== null || !retryFocused.current) return;
    retryFocused.current = false;
    if (document.activeElement === document.body) button.current?.focus();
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
        aria-describedby={describedBy}
        aria-busy={busy || undefined}
        aria-disabled={busy || undefined}
        className={cn(
          'justify-self-start max-desk:min-h-11 aria-disabled:cursor-progress aria-disabled:opacity-55',
          !compact && 'max-desk:w-full',
          inCards && 'text-phase-dominar hover:text-phase-dominar',
        )}
        onClick={busy ? undefined : toggle}
      >
        <Icon aria-hidden />
        {inCards ? 'Nos cards' : compact ? 'Cards' : 'Adicionar aos cards'}
      </Button>
      {failure !== null && (
        <RetryNotice role="status" className="mb-0">
          <span>{failure === 'add' ? 'Não foi possível adicionar.' : 'Não foi possível tirar.'}</span>
          <RetryButton
            variant="ghost"
            className="max-desk:min-h-11"
            aria-disabled={busy || undefined}
            onClick={busy ? undefined : failure === 'add' ? onAdd : onRemove}
            onFocus={() => {
              retryFocused.current = true;
            }}
            // Sem destino é o botão saindo da tela; com destino, o foco foi embora por vontade da pessoa.
            onBlur={(event) => {
              if (event.relatedTarget !== null) retryFocused.current = false;
            }}
          />
        </RetryNotice>
      )}
    </div>
  );
}
