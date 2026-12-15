import { Link, useLocation } from '@tanstack/react-router';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { PlaybackRate } from '@/domain/practice';
import {
  againLabel,
  doneMessage,
  formatClock,
  listensSummary,
  type RepeatMode,
  type RepeatRun,
  repeatStatus,
} from '@/domain/repeat';
import { usePlayerPosition } from '@/shared/audio/use-player';
import { originState } from '@/shared/lib/history-state';
import { cn } from '@/shared/lib/utils';
import { Button, buttonVariants } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
import { SpeedMenu } from './listen-parts';

const BAR_COUNT = 14;

// O anel com o tempo da vez, no centro; as barras balançam só enquanto toca. O avanço vai por atributo do SVG, nunca por
// `style=` (a CSP barra o atributo vindo do HTML do servidor).
export function DominateRing({
  durationMs,
  playing,
  atEnd,
}: {
  durationMs: number;
  playing: boolean;
  // Depois do fim a tela mostra o começo, parada.
  atEnd: boolean;
}) {
  const position = usePlayerPosition(200);
  const shown = atEnd ? 0 : Math.min(position, durationMs);
  const fraction = durationMs > 0 ? shown / durationMs : 0;
  return (
    <div className="relative mx-auto mt-2 size-[220px] desk:size-[300px]">
      <svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90">
        <circle cx="50" cy="50" r="45" fill="none" className="stroke-muted [stroke-width:4] desk:[stroke-width:3]" />
        <circle
          cx="50"
          cy="50"
          r="45"
          fill="none"
          strokeLinecap="round"
          strokeDasharray="282.74"
          strokeDashoffset={282.74 * (1 - fraction)}
          className="stroke-phase-dominar [stroke-width:4] desk:[stroke-width:3] transition-[stroke-dashoffset] duration-200 ease-linear motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center justify-items-center gap-0.5">
        <span data-ring-time="" className="font-mono text-[34px] leading-none tracking-tight desk:text-[46px]">
          {formatClock(shown)}
        </span>
        <span className="font-mono text-[11.5px] font-medium text-muted-foreground">de {formatClock(durationMs)}</span>
        <span aria-hidden className="mt-1.5 flex h-[30px] items-center justify-center gap-[3px]">
          {Array.from({ length: BAR_COUNT }, (_, index) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: barras fixas e sem identidade
              key={index}
              className={cn(
                'block h-[26px] w-[3px] origin-center rounded-[2px] bg-phase-dominar opacity-35 [transform:scaleY(0.25)]',
                playing &&
                  'animate-dominate-bar opacity-80 [&:nth-child(3n+1)]:[animation-delay:-0.35s] [&:nth-child(3n+2)]:[animation-delay:-0.7s]',
              )}
            />
          ))}
        </span>
      </div>
    </div>
  );
}

// As vezes do modo N: feitas, a atual e as que faltam.
export function RepeatDots({ mode, run, done }: { mode: RepeatMode; run: RepeatRun; done: boolean }) {
  if (mode.kind !== 'times') return null;
  return (
    <div aria-hidden className="mx-auto mt-3.5 mb-1 flex flex-wrap justify-center gap-1.5">
      {Array.from({ length: mode.times }, (_, index) => (
        <i
          // biome-ignore lint/suspicious/noArrayIndexKey: as vezes são só posições
          key={index}
          className={cn(
            'block h-1.5 w-[26px] rounded-[3px] bg-muted',
            index < run.passes
              ? 'bg-phase-dominar'
              : index === run.passes && !done && 'bg-[color-mix(in_oklab,var(--phase-dominar)_45%,var(--muted))]',
          )}
        />
      ))}
    </div>
  );
}

export function RepeatStatusLine({ mode, run, elapsedMs }: { mode: RepeatMode; run: RepeatRun; elapsedMs: number }) {
  return (
    <span data-repeat-status="" className="block font-mono text-xs font-medium text-muted-foreground">
      {repeatStatus(mode, run, elapsedMs)}
    </span>
  );
}

type ControlsProps = {
  playing: boolean;
  busy: boolean;
  rate: PlaybackRate;
  onToggle: () => void;
  onBack: () => void;
  onForward: () => void;
  onRate: (rate: PlaybackRate) => void;
};

// Voltar 5 s, tocar, avançar 5 s e a velocidade.
export function DominateControls({ playing, busy, rate, onToggle, onBack, onForward, onRate }: ControlsProps) {
  return (
    <div className="mt-1 flex items-center justify-center gap-3">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Voltar 5 segundos"
        className="size-11"
        onClick={onBack}
      >
        <SkipBack aria-hidden />
      </Button>
      <Button
        type="button"
        data-play=""
        aria-label={busy ? 'Carregando' : playing ? 'Pausar' : 'Tocar'}
        aria-busy={busy || undefined}
        className="size-[68px] rounded-full bg-foreground p-0 text-background hover:bg-foreground/90"
        onClick={onToggle}
      >
        {busy ? (
          <span className="size-5 animate-spin rounded-full border-2 border-background/40 border-t-background motion-reduce:animate-none" />
        ) : playing ? (
          <Pause aria-hidden className="size-[26px] fill-current" />
        ) : (
          <Play aria-hidden className="size-[26px] fill-current" />
        )}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Avançar 5 segundos"
        className="size-11"
        onClick={onForward}
      >
        <SkipForward aria-hidden />
      </Button>
      <SpeedMenu rate={rate} onChange={onRate} />
    </div>
  );
}

export function KeyHints() {
  return (
    <p className="mt-7 flex flex-wrap justify-center gap-3.5 text-[12.5px] text-muted-foreground max-desk:hidden">
      <span>
        <Kbd>espaço</Kbd> tocar
      </span>
      <span>
        <Kbd>←</Kbd> <Kbd>→</Kbd> 5 s
      </span>
      <span>
        <Kbd>-</Kbd> <Kbd>+</Kbd> velocidade
      </span>
    </p>
  );
}

const SEGMENT =
  'inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-[7px] px-2 font-sans text-[13px] font-semibold text-muted-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

// "Repetir": N vezes ou X minutos, e o valor com − e +. Mudar vale na hora (D5).
export function RepeatBox({
  mode,
  onKind,
  onStep,
}: {
  mode: RepeatMode;
  onKind: (kind: RepeatMode['kind']) => void;
  onStep: (direction: 1 | -1) => void;
}) {
  const times = mode.kind === 'times';
  return (
    <section
      aria-labelledby="repeat-label"
      className="mx-4 mt-4 grid gap-2.5 rounded-[14px] border border-border bg-card p-3 text-left desk:mx-0 desk:mt-0"
    >
      <span
        id="repeat-label"
        className="font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase"
      >
        Repetir
      </span>
      <div className="flex gap-0.5 rounded-[10px] bg-muted p-[3px]">
        <button
          type="button"
          aria-pressed={times}
          onClick={() => onKind('times')}
          className={cn(SEGMENT, times && 'bg-card text-foreground shadow-card')}
        >
          N vezes
        </button>
        <button
          type="button"
          aria-pressed={!times}
          onClick={() => onKind('minutes')}
          className={cn(SEGMENT, !times && 'bg-card text-foreground shadow-card')}
        >
          X minutos
        </button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          aria-label="Menos"
          className="size-11 p-0 font-mono text-lg"
          onClick={() => onStep(-1)}
        >
          −
        </Button>
        <span data-repeat-value="" className="font-read text-[22px] font-medium">
          {times ? mode.times : mode.minutes}
          <small className="ml-1 font-mono text-xs font-medium text-muted-foreground">{times ? 'vezes' : 'min'}</small>
        </span>
        <Button
          type="button"
          variant="outline"
          aria-label="Mais"
          className="size-11 p-0 font-mono text-lg"
          onClick={() => onStep(1)}
        >
          +
        </Button>
      </div>
    </section>
  );
}

// O fim: "Pronto", as escutas somadas e "Ouvir mais". O foco vai para "Ouvir mais" (o botão de tocar saiu da tela).
export function DoneView({
  mode,
  run,
  textId,
  variante,
  onAgain,
}: {
  mode: RepeatMode;
  run: RepeatRun;
  textId: string;
  variante: string | undefined;
  onAgain: () => void;
}) {
  const origin = originState(useLocation({ select: (location) => location.state }));
  const again = useRef<HTMLButtonElement>(null);
  useEffect(() => again.current?.focus(), []);
  return (
    <div className="mx-auto mt-2 w-full max-w-[340px] px-4 text-center">
      <p role="status" className="mt-2.5 font-read text-[19px] leading-snug font-medium">
        {doneMessage(mode, run)}
      </p>
      <span className="mt-1 block font-mono text-xs font-medium text-muted-foreground">{listensSummary(run)}</span>
      <div className="mt-4 grid gap-2">
        <Button ref={again} type="button" className="min-h-11" onClick={onAgain}>
          {againLabel(mode)}
        </Button>
        <Link
          to="/textos/$textId"
          params={{ textId }}
          search={{ variante }}
          state={origin}
          className={cn(buttonVariants({ variant: 'ghost' }), 'min-h-11 w-full')}
        >
          Voltar ao texto
        </Link>
      </div>
    </div>
  );
}

// Só no computador: onde a fase muda (D9) e as escutas do texto, com a divisão por fase (D16).
export function ThisText({ count, phaseLabel, split }: { count: number; phaseLabel: string; split: string | null }) {
  return (
    <div className="grid gap-3.5 max-desk:hidden">
      <span className="font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        Neste texto
      </span>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-border bg-card p-2.5">
          <b className="block font-read text-xl leading-tight font-medium">{count}</b>
          <span className="font-mono text-[10.5px] font-medium text-muted-foreground">
            {count === 1 ? 'escuta' : 'escutas'}
          </span>
        </div>
        <div className="rounded-xl border border-border bg-card p-2.5">
          <b className="block font-read text-xl leading-tight font-medium">{phaseLabel}</b>
          <span className="font-mono text-[10.5px] font-medium text-muted-foreground">fase</span>
        </div>
      </div>
      {split !== null && <span className="font-mono text-[11.5px] font-medium text-muted-foreground">{split}</span>}
      <p className="border-t border-border pt-3.5 text-[13px] text-muted-foreground">
        A fase muda no Detalhe do texto, em “Mudar de fase”.
      </p>
    </div>
  );
}
