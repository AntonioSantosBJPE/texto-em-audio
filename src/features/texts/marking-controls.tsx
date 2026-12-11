import { Check, Flag, Pause, Play, RotateCcw, Undo2 } from 'lucide-react';
import { type ComponentProps, type ReactNode, useRef } from 'react';
import { usePlayerPosition } from '@/shared/audio/use-player';
import { formatTenths } from '@/shared/lib/format-duration';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { MARK_MAIN_ID } from './use-marking';

// O relógio anda a cada décimo; só ele redesenha.
export function MarkClock({ className }: { className?: string }) {
  const position = usePlayerPosition(100);
  return <span className={className}>{formatTenths(position)}</span>;
}

export const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded-[5px] border border-b-2 border-primary-foreground/40 px-1.5 py-[3px] font-mono text-[11px] leading-none font-semibold text-primary-foreground">
    {children}
  </kbd>
);

// O botão que marca. O instante vale quando o dedo (ou o mouse) desce, não quando solta: `onPointerDown` marca e o
// `click` que vem depois dele é ignorado. Clique sem ponteiro (Enter no botão focado, leitor de tela) marca uma vez.
export function MarkButton({
  onMark,
  className,
  children,
  ...props
}: { onMark: () => void; children: ReactNode } & Omit<ComponentProps<typeof Button>, 'onClick' | 'onPointerDown'>) {
  const pointerHandled = useRef(false);
  return (
    <Button
      {...props}
      id={MARK_MAIN_ID}
      className={cn('w-full touch-manipulation whitespace-nowrap', className)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        pointerHandled.current = true;
        onMark();
      }}
      onPointerCancel={() => {
        pointerHandled.current = false;
      }}
      onBlur={() => {
        pointerHandled.current = false;
      }}
      onKeyDown={() => {
        pointerHandled.current = false;
      }}
      onClick={() => {
        if (pointerHandled.current) {
          pointerHandled.current = false;
          return;
        }
        onMark();
      }}
    >
      {children}
    </Button>
  );
}

type ToolsProps = {
  canUndo: boolean;
  running: boolean;
  rate: number;
  stacked?: boolean;
  onUndo: () => void;
  onPause: () => void;
  onRestart: () => void;
  onRate: (rate: number) => void;
};

const RATES = [0.75, 1] as const;
const rateLabel = (rate: number) => `${String(rate).replace('.', ',')}×`;

export function MarkTools({ canUndo, running, rate, stacked = false, onUndo, onPause, onRestart, onRate }: ToolsProps) {
  const tool = cn(
    'aria-disabled:opacity-50',
    stacked && 'h-auto min-h-12 flex-col gap-0.5 px-1 py-1 text-xs',
    !stacked && 'max-desk:min-h-11',
  );
  return (
    <>
      <Button variant="ghost" size="sm" className={tool} focusableWhenDisabled disabled={!canUndo} onClick={onUndo}>
        <Undo2 aria-hidden />
        Desfazer
      </Button>
      <Button variant="ghost" size="sm" className={tool} focusableWhenDisabled disabled={!running} onClick={onPause}>
        <Pause aria-hidden />
        Pausar
      </Button>
      <Button variant="ghost" size="sm" className={tool} focusableWhenDisabled disabled={!canUndo} onClick={onRestart}>
        <RotateCcw aria-hidden />
        Recomeçar
      </Button>
      <fieldset
        aria-label="Velocidade"
        className={cn('m-0 inline-flex rounded-[10px] border-0 bg-muted p-[3px]', !stacked && 'ml-auto')}
      >
        {RATES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={rate === value}
            className={cn(
              'min-h-9 min-w-11 cursor-pointer rounded-[7px] px-2.5 font-mono text-[12.5px] font-semibold text-muted-foreground max-desk:min-h-11',
              rate === value && 'bg-card text-foreground shadow-card',
            )}
            onClick={() => onRate(value)}
          >
            {rateLabel(value)}
          </button>
        ))}
      </fieldset>
    </>
  );
}

// O texto do botão principal: começar ou continuar, fim da frase, tentar de novo ou salvar.
export function MainLabel({
  full,
  failed,
  running,
  marked,
  current,
  phone,
}: {
  full: boolean;
  failed: boolean;
  running: boolean;
  marked: number;
  current: number;
  phone: boolean;
}) {
  const key = !phone && !full && !failed ? <Kbd>espaço</Kbd> : null;
  if (full)
    return (
      <>
        <Check aria-hidden />
        Salvar marcações
      </>
    );
  if (failed) return <>Tentar de novo</>;
  if (running) {
    return (
      <>
        <Flag aria-hidden />
        Fim da frase {current + 1} {key}
      </>
    );
  }
  return (
    <>
      <Play aria-hidden />
      {marked > 0 ? `Continuar da frase ${current + 1}` : 'Começar'} {key}
    </>
  );
}
