import { useEffect, useRef } from 'react';
import { CardButton } from '@/shared/cards/card-button';
import type { CardsFailure } from '@/shared/cards/use-cards';
import { cn } from '@/shared/lib/utils';

export type Offer = { term: string; sentenceId: string; original: string };

// A frase da palavra que acabou de virar "Aprender", para mandar aos cards (spec 4.7). Fica até a próxima decisão.
export function CardOffer({
  offer,
  inCards,
  busy,
  failure,
  onAdd,
  className,
}: {
  offer: Offer;
  inCards: boolean;
  busy: boolean;
  failure: CardsFailure | null;
  onAdd: () => void;
  className?: string;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const sending = useRef<string | null>(null);
  // No celular o aviso de falha nasce sob o rodapé fixo. Só a resposta de um envio rola: a oferta que aparece, não.
  useEffect(() => {
    if (busy) {
      sending.current = offer.sentenceId;
      return;
    }
    const answered = sending.current === offer.sentenceId;
    sending.current = null;
    if (!answered || failure === null) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [busy, failure, offer.sentenceId]);
  return (
    <div
      ref={strip}
      data-card-offer=""
      className={cn(
        'flex min-h-[62px] items-center justify-between gap-3 rounded-xl border border-border bg-card py-2.5 pr-2.5 pl-3.5 text-sm max-desk:min-h-0 max-desk:gap-2 max-desk:py-1.5 max-desk:text-[13px] max-desk:scroll-mb-32',
        className,
      )}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <b className="font-read text-[17px] font-medium">{offer.term}</b> marcada para aprender
        <small
          lang=""
          className="line-clamp-2 block max-desk:line-clamp-1 font-read text-sm text-muted-foreground italic"
        >
          {offer.original}
        </small>
      </span>
      <CardButton
        // Outra frase é outro botão: o foco e o "Tentar de novo" da anterior não passam para ela.
        key={offer.sentenceId}
        inCards={inCards}
        busy={busy}
        failure={failure}
        onAdd={onAdd}
        labels={{ add: 'Adicionar a frase aos cards', added: 'Frase nos cards' }}
        icon={null}
        shortcut="c"
        className="mt-0 flex-none justify-items-end max-desk:max-w-[160px] [&_button]:max-desk:h-auto [&_button]:max-desk:whitespace-normal [&_button]:max-desk:leading-tight"
      />
    </div>
  );
}
