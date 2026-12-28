import { Popover } from '@base-ui/react/popover';
import { Merge, Volume2 } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, type RefObject, useId, useRef } from 'react';
import type { WordStatus } from '@/domain/words/count';
import { MEANING_MAX, type Word } from '@/domain/words/ops';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { MeaningField } from '@/shared/words/meaning-field';
import { StatusChoice } from '@/shared/words/status-choice';
import { WordNotices } from '@/shared/words/word-notices';

export type WordPanelProps = {
  word: Word;
  // A base do grupo; a própria palavra quando não está agrupada. O significado mostrado e editado é o dela.
  unit: Word;
  times: number;
  texts: number;
  onStatus: (status: WordStatus) => void;
  onMeaning: (value: string) => void;
  // Por que não dá para ouvir daqui (frase sem tempo, sem áudio), ou `null`.
  listenBlocked: string | null;
  onListen: () => void;
  onGroup?: (() => void) | undefined;
  dictionary?: ReactNode;
  // A oferta da frase para os cards, depois de "Aprendendo".
  cards?: ReactNode;
};

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

function Card({ title, whyId, ...props }: WordPanelProps & { title: ReactNode; whyId: string }) {
  const { word, unit, times, texts, listenBlocked } = props;
  return (
    <>
      {title}
      <p className="mt-0.5 mb-2.5 font-mono text-xs text-muted-foreground">
        {count(times, 'vez', 'vezes')} neste texto · {count(texts, 'texto', 'textos')}
      </p>
      <MeaningField
        term={unit.term}
        value={unit.meaning}
        onSave={props.onMeaning}
        maxLength={MEANING_MAX}
        label="Significado"
        placeholder="Adicionar significado"
        className="mb-2.5"
      />
      <StatusChoice value={word.status} onChange={props.onStatus} />
      {props.cards}
      <Button
        type="button"
        variant="outline"
        data-listen=""
        aria-disabled={listenBlocked !== null || undefined}
        aria-describedby={listenBlocked !== null ? whyId : undefined}
        className="mt-2.5 w-full max-desk:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-55"
        onClick={listenBlocked === null ? props.onListen : undefined}
      >
        <Volume2 aria-hidden />
        Ouvir desta frase
      </Button>
      {listenBlocked !== null && (
        <p id={whyId} className="mt-1.5 text-[13px] text-muted-foreground">
          {listenBlocked}
        </p>
      )}
      {(props.onGroup !== undefined || props.dictionary !== undefined) && (
        <div className="mt-2 flex items-center justify-between gap-2">
          {props.onGroup !== undefined && (
            <Button type="button" variant="ghost" className="pl-1 max-desk:min-h-11" onClick={props.onGroup}>
              <Merge aria-hidden />
              Agrupar com…
            </Button>
          )}
          {props.dictionary}
        </div>
      )}
      <WordNotices />
    </>
  );
}

const TITLE = 'm-0 font-read text-[30px] leading-[1.15] font-medium [overflow-wrap:anywhere]';

function Heading({ word }: { word: Word }) {
  return (
    <>
      {word.term}
      {word.baseTerm !== null && (
        <span className="font-sans text-[13.5px] font-normal text-muted-foreground"> · forma de {word.baseTerm}</span>
      )}
    </>
  );
}

const STOPS = 'input:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]';

// O popover não é modal: o Tab sairia dele para a página com ele aberto, e os atalhos ficariam mudos. Na ponta, ele
// fecha e o foco volta à palavra.
function leaveOnTab(event: KeyboardEvent<HTMLElement>, anchor: HTMLElement, onClose: () => void) {
  if (event.key !== 'Tab') return;
  const stops = [...event.currentTarget.querySelectorAll<HTMLElement>(STOPS)];
  const out = event.shiftKey
    ? event.target === stops[0] || event.target === event.currentTarget
    : event.target === stops.at(-1);
  if (!out) return;
  event.preventDefault();
  anchor.focus();
  onClose();
}

// O quadro da palavra: popover ancorado nela no computador, gaveta no celular. Esc fecha e devolve o foco à palavra
// (D22). Não é modal no computador: clicar fora fecha e o clique segue (tocar a frase, abrir outra palavra).
export function WordPanel({
  anchor,
  phone,
  onClose,
  ...props
}: WordPanelProps & { anchor: HTMLElement; phone: boolean; onClose: () => void }) {
  const whyId = useId();
  const popup = useRef<HTMLDivElement>(null);
  const last: RefObject<HTMLElement> = { current: anchor };
  const onOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  if (phone) {
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent
          ref={popup}
          initialFocus={popup}
          finalFocus={last}
          className="top-auto bottom-0 left-0 block max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 rounded-b-none rounded-t-[22px] border-0 px-[18px] pt-4 pb-6"
        >
          <Card
            {...props}
            whyId={whyId}
            title={
              <DialogTitle className={TITLE}>
                <Heading word={props.word} />
              </DialogTitle>
            }
          />
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Popover.Root open onOpenChange={onOpenChange}>
      <Popover.Portal>
        <Popover.Positioner anchor={anchor} side="bottom" align="start" sideOffset={8} className="z-50">
          <Popover.Popup
            ref={popup}
            aria-label="Palavra"
            // Sem abrir o teclado nem roubar a primeira tecla: o foco fica no quadro, o Tab entra no significado.
            initialFocus={popup}
            finalFocus={last}
            onKeyDown={(event) => leaveOnTab(event, anchor, onClose)}
            className="max-h-[var(--available-height)] w-[340px] overflow-y-auto rounded-2xl border border-border bg-card p-4 font-sans text-card-foreground shadow-card outline-none"
          >
            <Card
              {...props}
              whyId={whyId}
              title={
                <Popover.Title className={TITLE}>
                  <Heading word={props.word} />
                </Popover.Title>
              }
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
