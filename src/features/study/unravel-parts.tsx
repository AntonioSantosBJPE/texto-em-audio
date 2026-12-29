import { Link, useLocation } from '@tanstack/react-router';
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { type ReactNode, type Ref, useRef } from 'react';
import { FocusHeading } from '@/shared/components/focus/focus-heading';
import { originState } from '@/shared/lib/history-state';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { Button, buttonVariants } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { Kbd } from '@/shared/ui/kbd';
import { ModeSwitch } from './mode-switch';

// A lista rola até a frase atual quando ela passa a ser a atual (a ausência do método é só do ambiente de teste).
const scrollToCurrent = (element: HTMLButtonElement | null) => element?.scrollIntoView?.({ block: 'nearest' });

const pad = (n: number) => String(n).padStart(2, '0');

// A cor e a largura por variável CSS, nunca por `style=` (a CSP barra o atributo vindo do HTML do servidor).
export function ThinProgress({ percent, className }: { percent: number; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  useCssVar(ref, '--p', `${percent}%`);
  return (
    <span aria-hidden className={cn('block h-[3px] overflow-hidden rounded-[3px] bg-muted', className)}>
      <i ref={ref} className="block h-full w-[var(--p,0%)] bg-phase-desvendar transition-[width] duration-300" />
    </span>
  );
}

export type ListItem = { id: string; original: string };

// No celular o contador "3 / 8" abre a lista de frases.
function Counter({ current, total, onOpen }: CounterView) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onOpen}
      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 font-mono text-[13px] font-medium text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring desk:hidden"
    >
      <span aria-hidden>
        {current} / {total}
      </span>
      <span className="sr-only">{`Frase ${current} de ${total}, abrir a lista`}</span>
      <ChevronDown aria-hidden className="size-3.5" />
    </button>
  );
}

// A faixa do alto: voltar ao Detalhe (na mesma variante), o título e, no celular, o contador.
export function TopBar({
  textId,
  variante,
  number,
  title,
  language,
  variantLabel,
  counter,
  action,
}: {
  textId: string;
  variante: string | undefined;
  number: number;
  title: string;
  language: string;
  variantLabel: string;
  counter: CounterView | null;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-2 border-b border-border bg-card py-1.5 pr-3 pl-2 desk:flex-nowrap desk:gap-3 desk:px-[22px] desk:py-3.5">
      <FocusHeading
        textId={textId}
        variant={variante}
        number={number}
        title={title}
        language={language}
        layout="row"
        label={
          variantLabel === '' ? (
            'Desvendar'
          ) : (
            <>
              <span className="max-desk:hidden">Desvendar · </span>
              {variantLabel}
            </>
          )
        }
      />
      <div className="flex items-center justify-end gap-2 desk:order-last desk:flex-1 desk:gap-5">
        {action}
        {counter === null ? <span aria-hidden className="w-11 desk:hidden" /> : <Counter {...counter} />}
      </div>
      <ModeSwitch
        mode="unravel"
        textId={textId}
        variante={variante}
        className="order-last mt-1 mb-0.5 ml-2 w-full max-desk:mr-0 desk:order-none desk:m-0 desk:w-[360px]"
      />
    </header>
  );
}

export type CounterView = { current: number; total: number; onOpen: () => void };

// As frases em lista: a atual marcada, cada uma um botão que abre a frase.
export function SentenceItems({
  items,
  currentIndex,
  language,
  onPick,
  className,
}: {
  items: readonly ListItem[];
  currentIndex: number | null;
  language: string;
  onPick: (index: number) => void;
  className?: string;
}) {
  return (
    <ol className={cn('m-0 grid list-none gap-px overflow-auto p-0', className)}>
      {items.map((item, index) => {
        const isCurrent = index === currentIndex;
        return (
          <li key={item.id}>
            <button
              type="button"
              ref={isCurrent ? scrollToCurrent : undefined}
              aria-current={isCurrent ? 'true' : undefined}
              onClick={() => onPick(index)}
              className={cn(
                'grid min-h-11 w-full cursor-pointer grid-cols-[24px_1fr] gap-2.5 rounded-lg px-2 py-2 text-left font-read text-[15.5px] leading-[1.35] [overflow-wrap:anywhere] hover:bg-muted focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-ring desk:min-h-9 desk:py-[7px] desk:text-[14.5px] desk:leading-[1.3]',
                isCurrent && 'bg-muted font-medium shadow-[inset_3px_0_0_var(--phase-desvendar)] desk:bg-card',
              )}
            >
              <span aria-hidden className="pt-[3px] font-mono text-[11.5px] font-medium text-muted-foreground">
                {pad(index + 1)}
              </span>
              <span lang={language}>{item.original}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// No computador a lista fica ao lado da frase o tempo todo.
export function SideList({
  items,
  currentIndex,
  position,
  language,
  onPick,
}: {
  items: readonly ListItem[];
  currentIndex: number | null;
  // "3" na frase 3, ou o total depois da última.
  position: number;
  language: string;
  onPick: (index: number) => void;
}) {
  return (
    <aside
      aria-label="Frases"
      className="flex min-w-0 flex-col gap-2.5 border-r border-border bg-[color-mix(in_oklab,var(--card)_50%,var(--background))] py-[18px] pr-3.5 pl-[18px] max-desk:hidden"
    >
      <div className="flex items-baseline justify-between font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        <h2 className="m-0 text-[11px] font-semibold">Frases</h2>
        <span>
          {position} / {items.length}
        </span>
      </div>
      <ThinProgress percent={(position / items.length) * 100} />
      <SentenceItems
        items={items}
        currentIndex={currentIndex}
        language={language}
        onPick={onPick}
        className="max-h-[540px]"
      />
    </aside>
  );
}

// No celular a lista abre por baixo, como uma gaveta, a partir do contador.
export function SentenceSheet({
  open,
  onOpenChange,
  items,
  currentIndex,
  language,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly ListItem[];
  currentIndex: number | null;
  language: string;
  onPick: (index: number) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-auto bottom-0 left-0 flex max-h-[75dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-b-none rounded-t-[22px] border-0 px-3.5 pt-3.5 pb-5">
        <div className="flex items-center justify-between pb-2 pl-1.5">
          <DialogTitle className="font-sans text-base font-semibold">Frases</DialogTitle>
          <DialogClose render={<Button variant="ghost" className="min-h-11" />}>Fechar</DialogClose>
        </div>
        <SentenceItems
          items={items}
          currentIndex={currentIndex}
          language={language}
          onPick={onPick}
          className="min-h-0 flex-1"
        />
      </DialogContent>
    </Dialog>
  );
}

// Anterior e próxima. No celular ficam presos ao pé da tela; no computador seguem a frase, à direita. A primeira frase não
// tem anterior, mas o botão continua no lugar (e com o foco, se o tinha).
export function StepButtons({
  isFirst,
  isLast,
  onPrevious,
  onNext,
}: {
  isFirst: boolean;
  isLast: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <div className="sticky bottom-0 mt-auto flex max-desk:-mx-5 items-center gap-2 border-t border-border bg-card px-4 pt-3 pb-5 desk:static desk:mt-6 desk:justify-end desk:gap-1.5 desk:border-0 desk:bg-transparent desk:p-0">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Anterior"
        aria-disabled={isFirst || undefined}
        className="size-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-55 aria-disabled:hover:bg-transparent"
        onClick={isFirst ? undefined : onPrevious}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <Button type="button" className="h-11 max-desk:flex-1 desk:h-[38px]" onClick={onNext}>
        {isLast ? 'Concluir' : 'Próxima'}
        <ChevronRight aria-hidden />
      </Button>
    </div>
  );
}

// As teclas, só no computador (no celular não há teclado).
export function KeysHint() {
  return (
    <p className="mt-[30px] flex flex-wrap gap-3.5 text-[12.5px] text-muted-foreground max-desk:hidden">
      <span>
        <Kbd>←</Kbd> <Kbd>→</Kbd> frase
      </span>
      <span>
        <Kbd>espaço</Kbd> ouvir
      </span>
      <span>
        <Kbd>T</Kbd> tradução
      </span>
    </p>
  );
}

// Abriu direto na frase salva (spec 4.2, D3): diz onde está e deixa voltar ao começo.
export function ResumeNotice({ sentence, onRestart }: { sentence: number; onRestart: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-border bg-card py-1 pr-1 pl-3.5 text-[13.5px] text-muted-foreground max-desk:mt-2.5 max-desk:flex-nowrap max-desk:gap-1 max-desk:pr-0.5 max-desk:pl-2.5 max-desk:text-[13px] max-desk:whitespace-nowrap"
    >
      <span>Continuando da frase {sentence}</span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 text-foreground max-desk:px-1.5 max-desk:text-[13px]"
        onClick={onRestart}
      >
        Começar do início
      </Button>
    </div>
  );
}

// Depois da última frase. A fase do texto não muda.
export function EndPanel({
  total,
  textId,
  variante,
  onAgain,
  headingRef,
}: {
  total: number;
  textId: string;
  variante: string | undefined;
  onAgain: () => void;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const origin = originState(useLocation({ select: (location) => location.state }));
  return (
    <div className="m-auto w-full max-w-[340px] px-2.5 py-[26px] text-center">
      <div className="mx-auto mb-3.5 grid size-[54px] place-items-center rounded-full bg-[color-mix(in_oklab,var(--phase-desvendar)_14%,transparent)] text-phase-desvendar">
        <Check aria-hidden className="size-[26px]" />
      </div>
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="mb-[18px] font-read text-2xl leading-tight font-medium outline-none"
      >
        {total === 1 ? 'Você chegou ao fim da única frase' : `Você chegou ao fim das ${total} frases`}
      </h2>
      <Link
        to="/textos/$textId"
        params={{ textId }}
        search={{ variante }}
        state={origin}
        className={cn(buttonVariants(), 'h-[46px] w-full text-[15px]')}
      >
        Voltar ao texto
      </Link>
      <Button type="button" variant="ghost" className="mt-1.5 h-11 w-full" onClick={onAgain}>
        Ver de novo
      </Button>
    </div>
  );
}

// Variante sem frases (pela URL): nada para desvendar, o caminho é completar o texto.
export function NoSentences({ textId, variante }: { textId: string; variante: string | undefined }) {
  const origin = originState(useLocation({ select: (location) => location.state }));
  return (
    <div className="grid justify-items-center gap-2 px-2 py-[26px] text-center">
      <h1 className="font-read text-xl leading-tight font-medium">Este texto ainda não tem frases</h1>
      <p className="text-[13px] text-muted-foreground">Adicione as frases para começar a estudar.</p>
      <Link
        to="/textos/$textId/editar"
        params={{ textId }}
        search={{ variante }}
        className={cn(buttonVariants({ size: 'sm' }), 'max-desk:min-h-11')}
      >
        Adicionar frases
      </Link>
      <Link
        to="/textos/$textId"
        params={{ textId }}
        search={{ variante }}
        state={origin}
        className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'max-desk:min-h-11')}
      >
        Voltar ao texto
      </Link>
    </div>
  );
}
