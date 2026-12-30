import { Check, Eye, Minus, Plus, Volume2 } from 'lucide-react';
import { memo } from 'react';
import { isMarked, isStartAdjustable } from '@/domain/marking';
import { formatTenths } from '@/shared/lib/format-duration';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import type { SentenceItem } from './editor-model';

export type FineSide = 'start' | 'end';

// Ações do ajuste fino: identidade fixa, recebem a chave da frase (a lista muda, a função não).
export type FineActions = {
  toggle: (key: string) => void;
  adjust: (key: string, side: FineSide, direction: -1 | 1) => void;
  listen: (key: string) => void;
};

const STEP_NAME: Record<FineSide, string> = { start: 'Início', end: 'Fim' };

function Stepper({
  side,
  value,
  short,
  onAdjust,
}: {
  side: FineSide;
  value: number;
  short: boolean;
  onAdjust: (side: FineSide, direction: -1 | 1) => void;
}) {
  const label = STEP_NAME[side];
  return (
    <span className={cn('flex items-center gap-1.5', short && 'gap-0.5')}>
      <span className={cn('min-w-[34px] text-xs font-semibold text-muted-foreground', short && 'min-w-[26px]')}>
        {label}
      </span>
      <Button
        variant="outline"
        size="icon"
        className="size-9 max-desk:size-11"
        aria-label={`${label}: menos 0,1 segundo`}
        onClick={() => onAdjust(side, -1)}
      >
        <Minus aria-hidden />
      </Button>
      <span className={cn('min-w-14 text-center font-mono text-[13px] font-semibold', short && 'min-w-[50px]')}>
        {formatTenths(value)}
      </span>
      <Button
        variant="outline"
        size="icon"
        className="size-9 max-desk:size-11"
        aria-label={`${label}: mais 0,1 segundo`}
        onClick={() => onAdjust(side, 1)}
      >
        <Plus aria-hidden />
      </Button>
    </span>
  );
}

type FineProps = {
  item: SentenceItem;
  // O início só se ajusta na primeira frase ou depois de um espaço.
  startAdjustable: boolean;
  // Cartão da frase anterior, no celular: sem o "Início" e com "Ouvir" curto.
  short?: boolean;
  actions: Pick<FineActions, 'adjust' | 'listen'>;
};

// Fim com − e + de 0,1 s, início quando solto e "Ouvir trecho".
export const FineAdjust = memo(function FineAdjust({ item, startAdjustable, short = false, actions }: FineProps) {
  if (!isMarked(item)) return null;
  const { key } = item;
  const onAdjust = (side: FineSide, direction: -1 | 1) => actions.adjust(key, side, direction);
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-[18px] gap-y-2 px-3 pb-3 pl-[50px] max-desk:pl-10',
        short && 'flex-nowrap justify-between gap-1 p-0',
      )}
    >
      {startAdjustable && !short && <Stepper side="start" value={item.startMs} short={false} onAdjust={onAdjust} />}
      <Stepper side="end" value={item.endMs} short={short} onAdjust={onAdjust} />
      <Button variant="ghost" size="sm" className="max-desk:min-h-11" onClick={() => actions.listen(key)}>
        <Volume2 aria-hidden />
        {short ? 'Ouvir' : 'Ouvir trecho'}
      </Button>
    </div>
  );
});

type RowProps = {
  item: SentenceItem;
  index: number;
  lang: string;
  // A frase em que a marcação está agora.
  current: boolean;
  // O ajuste fino está aberto nesta frase.
  open: boolean;
  startAdjustable: boolean;
  actions: FineActions;
};

const ROW_LINE =
  'grid min-h-11 w-full grid-cols-[28px_minmax(0,1fr)_auto] items-baseline gap-2.5 rounded-[10px] px-3 py-2.5 text-left font-read text-[17px] leading-[1.45] max-desk:grid-cols-[22px_minmax(0,1fr)] max-desk:px-2';

const MarkingRow = memo(function MarkingRow({ item, index, lang, current, open, startAdjustable, actions }: RowProps) {
  const marked = isMarked(item);
  const check = marked && item.timing === 'check';
  const content = (
    <>
      <span className={cn('font-mono text-[11.5px] font-medium text-muted-foreground', check && 'text-foreground')}>
        {String(index + 1).padStart(2, '0')}
      </span>
      <span lang={lang} className="[overflow-wrap:anywhere]">
        {item.original}
      </span>
      <span
        className={cn(
          'flex items-center gap-1.5 font-mono text-xs font-medium whitespace-nowrap text-muted-foreground max-desk:col-start-2 max-desk:flex-wrap',
          check && 'text-foreground',
        )}
      >
        {marked ? (
          <>
            {check ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-phase-praticar/55 bg-card px-2 py-1 font-sans text-xs leading-none font-semibold text-[color-mix(in_oklab,var(--phase-praticar)_60%,var(--foreground))]">
                <Eye aria-hidden className="size-[13px] stroke-[2.2]" />
                Conferir
              </span>
            ) : (
              <Check aria-hidden className="size-3.5 stroke-[2.6] text-phase-dominar" />
            )}
            {formatTenths(item.startMs)} – {formatTenths(item.endMs)}
          </>
        ) : current ? (
          'marcando…'
        ) : (
          'sem tempo'
        )}
      </span>
    </>
  );
  return (
    <li
      data-row={item.key}
      aria-current={current ? 'true' : undefined}
      className={cn(
        'rounded-[10px]',
        !marked && 'text-muted-foreground',
        current &&
          'bg-highlight-soft text-foreground shadow-[inset_3px_0_0_var(--foreground)] [&_.font-mono]:text-foreground',
        open && marked && !check && 'bg-muted/60',
        check && 'bg-phase-praticar/8',
      )}
    >
      {marked ? (
        <button
          type="button"
          aria-expanded={open}
          className={cn(ROW_LINE, 'cursor-pointer hover:bg-muted/55')}
          onClick={() => actions.toggle(item.key)}
        >
          {content}
        </button>
      ) : (
        <div className={ROW_LINE}>{content}</div>
      )}
      {open && marked && <FineAdjust item={item} startAdjustable={startAdjustable} actions={actions} />}
    </li>
  );
});

type ListProps = {
  sentences: readonly SentenceItem[];
  lang: string;
  // Índice da frase em que a marcação está (−1 fora da marcação).
  currentIndex: number;
  openKey: string | null;
  actions: FineActions;
  className?: string;
};

// A lista das frases com o tempo de cada uma. Cada linha só redesenha quando a frase dela, o destaque ou o ajuste aberto
// mudam.
export function MarkingList({ sentences, lang, currentIndex, openKey, actions, className }: ListProps) {
  return (
    <ul
      className={cn(
        'm-0 grid list-none gap-0.5 rounded-[14px] border border-border bg-card p-1.5 max-desk:p-1',
        className,
      )}
    >
      {sentences.map((item, index) => (
        <MarkingRow
          key={item.key}
          item={item}
          index={index}
          lang={lang}
          current={index === currentIndex}
          open={item.key === openKey}
          startAdjustable={item.key === openKey && isStartAdjustable(sentences, index)}
          actions={actions}
        />
      ))}
    </ul>
  );
}
