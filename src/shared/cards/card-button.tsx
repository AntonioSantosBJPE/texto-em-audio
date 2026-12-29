import { Check, type LucideIcon, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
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
  labels,
  icon,
  shortcut,
  className,
}: {
  inCards: boolean;
  busy: boolean;
  failure: CardsFailure | null;
  onAdd: () => void;
  // Sem ele o botão só adiciona: depois, fica como aviso no mesmo lugar (e o foco com ele).
  onRemove?: (() => void) | undefined;
  // Numa lista de frases: "Cards" ao lado do resto, sem ocupar a largura.
  compact?: boolean;
  // Numa lista, o ID da frase de que o botão é.
  describedBy?: string;
  // Na oferta depois de "Aprender": outros textos, o ícone de antes de adicionar (`null` para nenhum) e a tecla.
  labels?: { add: string; added: string } | undefined;
  icon?: LucideIcon | null;
  shortcut?: string | undefined;
  className?: string | undefined;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const retryFocused = useRef(false);
  // O "Tentar de novo" sumiu com o foco nele (deu certo, ou a pessoa passou a uma frase sem falha): o foco vai para o botão.
  useEffect(() => {
    if (failure !== null || !retryFocused.current) return;
    retryFocused.current = false;
    if (document.activeElement === document.body) button.current?.focus();
  }, [failure]);
  const done = inCards && onRemove === undefined;
  const toggle = inCards ? onRemove : onAdd;
  const Icon = inCards ? Check : icon === undefined ? Plus : icon;
  const label = inCards ? (labels?.added ?? 'Nos cards') : (labels?.add ?? (compact ? 'Cards' : 'Adicionar aos cards'));
  return (
    <div className={cn('mt-3.5 grid gap-3', className)}>
      <Button
        ref={button}
        type="button"
        variant="outline"
        aria-pressed={inCards}
        aria-describedby={describedBy}
        aria-busy={busy || undefined}
        aria-disabled={busy || done || undefined}
        aria-keyshortcuts={inCards ? undefined : shortcut}
        className={cn(
          'justify-self-start max-desk:min-h-11 aria-disabled:cursor-progress aria-disabled:opacity-55',
          done &&
            'border-transparent bg-transparent hover:bg-transparent aria-disabled:cursor-default aria-disabled:opacity-100',
          !compact && 'max-desk:w-full',
          inCards && 'text-phase-dominar hover:text-phase-dominar',
          // Com o fundo do hover a cor pura dá 3,9:1: texto sobre fundo tingido leva 30% de tinta (design/README.md).
          inCards && !done && 'hover:text-[color-mix(in_oklab,var(--phase-dominar)_70%,var(--foreground))]',
        )}
        onClick={busy ? undefined : toggle}
      >
        {Icon !== null && <Icon aria-hidden />}
        {label}
        {shortcut !== undefined && !inCards && (
          <Kbd aria-hidden className="uppercase max-desk:hidden">
            {shortcut}
          </Kbd>
        )}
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
