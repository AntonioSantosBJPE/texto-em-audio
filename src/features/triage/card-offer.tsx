import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { CardButton } from '@/shared/cards/card-button';
import type { CardsFailure } from '@/shared/cards/use-cards';
import { cn } from '@/shared/lib/utils';

export type Offer = { term: string; sentenceId: string; original: string };

// No celular a faixa flutua acima do rodapé só se ali não cobrir controle do cartão (tela alta o bastante); senão vai
// para logo abaixo dele. A conta é com a página no alto: rolando, o cartão só sobe.
export function useOfferFloats(
  phone: boolean,
  column: RefObject<HTMLElement | null>,
  footer: RefObject<HTMLElement | null>,
  // O que muda a altura do cartão ou a faixa: palavra, status e frase oferecida.
  changes: string | null,
): boolean {
  const [floats, setFloats] = useState(true);
  // Trocar de lugar remonta a faixa: se o foco estava nela, volta para o botão.
  const refocus = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a troca de lugar é o que dispara
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    document.querySelector<HTMLElement>('[data-card-offer] button')?.focus({ preventScroll: true });
  }, [floats]);
  useLayoutEffect(() => {
    if (!phone || changes === null) return;
    const measure = () => {
      const root = column.current;
      const offer = document.querySelector<HTMLElement>('[data-card-offer]');
      // A última linha de controles do cartão; sem cartão (fim da triagem), o quadro inteiro.
      const last = root?.querySelector('[aria-label="Próxima palavra"]') ?? root?.firstElementChild;
      if (!last || offer === null || footer.current === null) return;
      // `clientHeight`, e não `innerHeight`: no celular ele não muda quando a barra do navegador recolhe na rolagem nem
      // quando o teclado abre, então a faixa não troca de lugar sozinha.
      const height = document.documentElement.clientHeight;
      const limit = height - footer.current.offsetHeight - offer.offsetHeight - 10;
      const next = last.getBoundingClientRect().bottom + window.scrollY <= limit;
      refocus.current = offer.contains(document.activeElement);
      setFloats(next);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [phone, column, footer, changes]);
  return floats;
}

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
  return (
    <div
      data-card-offer=""
      className={cn(
        'flex min-h-[62px] items-center justify-between gap-3 rounded-xl border border-border bg-card py-2.5 pr-2.5 pl-3.5 text-sm max-desk:min-h-0 max-desk:gap-2 max-desk:py-1.5 max-desk:text-[13px]',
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
