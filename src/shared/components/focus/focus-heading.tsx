import { Link, useLocation } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { originState } from '@/shared/lib/history-state';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';

type Props = {
  textId: string;
  variante: string | undefined;
  number: number;
  title: string;
  language: string;
  // O que vem depois de `#nnn ·` (a modalidade, a variante); `null` deixa só o número.
  label: ReactNode;
  // `row`: no computador o rótulo vem depois do título, na mesma linha, e o bloco centraliza no celular (Desvendar).
  // `stacked`: o rótulo fica sempre acima do título, alinhado à esquerda (Praticar).
  layout: 'row' | 'stacked';
};

// A ponta esquerda da faixa do alto: voltar ao texto (na mesma variante), `#nnn · rótulo` e o título da página.
export function FocusHeading({ textId, variante, number, title, language, label, layout }: Props) {
  const origin = originState(useLocation({ select: (location) => location.state }));
  const row = layout === 'row';
  return (
    <div className={row ? 'flex min-w-0 flex-1 items-center gap-2' : 'flex min-w-0 items-center gap-2'}>
      <Link
        to="/textos/$textId"
        params={{ textId }}
        search={{ variante }}
        state={origin}
        aria-label="Voltar ao texto"
        className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'size-11 shrink-0')}
      >
        <ChevronLeft aria-hidden />
      </Link>
      <div
        className={
          row
            ? 'flex min-w-0 flex-1 flex-col text-center desk:flex-row desk:items-baseline desk:gap-2.5 desk:text-left'
            : 'flex min-w-0 flex-col'
        }
      >
        <small
          className={
            row
              ? 'block truncate font-mono text-[10.5px] font-medium text-muted-foreground uppercase desk:order-last desk:text-[11px]'
              : 'block truncate font-mono text-[10.5px] font-medium text-muted-foreground uppercase desk:text-[11px]'
          }
        >
          #{String(number).padStart(3, '0')}
          {label === null ? null : <> · {label}</>}
        </small>
        <h1 lang={language} className="m-0 truncate font-read text-[15px] leading-tight font-medium desk:text-[17px]">
          {title}
        </h1>
      </div>
    </div>
  );
}
