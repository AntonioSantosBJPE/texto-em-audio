import { useMemo, useRef } from 'react';
import { usePlayer, usePlayerPosition } from '@/shared/audio/use-player';
import { formatDuration } from '@/shared/lib/format-duration';
import { useCssVar } from '@/shared/lib/use-css-var';

const WAVE_BARS = 200;

// 1.000 pontos viram 200 barras finas (o maior de cada grupo), como no protótipo.
export function wavePath(peaks: readonly number[]): string {
  const group = Math.max(1, Math.floor(peaks.length / WAVE_BARS));
  let out = '';
  for (let bar = 0; bar < WAVE_BARS; bar++) {
    const peak = peaks.slice(bar * group, (bar + 1) * group).reduce((top, value) => Math.max(top, value), 0);
    const height = 3 + (peak / 100) * 61;
    out += `M${bar} ${36 - height / 2}h.6v${height}h-.6z`;
  }
  return out;
}

export function Bars({ path, className }: { path: string; className: string }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${WAVE_BARS} 72`} preserveAspectRatio="none" className={className}>
      <path d={path} fill="currentColor" />
    </svg>
  );
}

// O tempo andando: só este pedaço redesenha a cada passo da posição (a lista e o editor não).
function Clock({ active, ended }: { active: boolean; ended: boolean }) {
  const position = usePlayerPosition(1000);
  return <span>{formatDuration(active && !ended ? position : 0)}</span>;
}

type WaveSliderProps = {
  peaks: readonly number[];
  durationMs: number;
  // O áudio desta variante é o que está carregado no player? Senão a onda fica parada no começo.
  active: boolean;
  ended: boolean;
};

// A onda é o controle de posição: clique, arraste e teclado (setas 5 s, Home e End). Um `input range` transparente por
// cima dela dá tudo isso, com o papel e os valores certos para o leitor de tela.
export function WaveSlider({ peaks, durationMs, active, ended }: WaveSliderProps) {
  const player = usePlayer();
  const position = usePlayerPosition(100);
  const shown = active && !ended ? Math.min(position, durationMs) : 0;
  const path = useMemo(() => wavePath(peaks), [peaks]);
  const root = useRef<HTMLDivElement>(null);
  useCssVar(root, '--p', `${durationMs > 0 ? (shown / durationMs) * 100 : 0}%`);
  return (
    <div>
      <div
        ref={root}
        className="relative block w-full rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-solid has-[:focus-visible]:outline-ring after:pointer-events-none after:absolute after:-top-0.5 after:-bottom-0.5 after:left-[var(--p,0%)] after:w-0.5 after:rounded-sm after:bg-foreground after:content-['']"
      >
        <Bars
          path={path}
          className="block h-[72px] w-full text-[color-mix(in_oklab,var(--foreground)_38%,transparent)]"
        />
        <Bars
          path={path}
          className="absolute inset-0 block h-[72px] w-full text-primary [clip-path:inset(0_calc(100%-var(--p,0%))_0_0)]"
        />
        <input
          type="range"
          aria-label="Posição do áudio"
          aria-valuetext={`${formatDuration(shown)} de ${formatDuration(durationMs)}`}
          min={0}
          max={durationMs}
          step={1}
          value={shown}
          disabled={!active}
          className="absolute inset-0 m-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
          onChange={(event) => player?.seekTo(Number(event.target.value))}
          onKeyDown={(event) => {
            if (
              event.key !== 'ArrowLeft' &&
              event.key !== 'ArrowRight' &&
              event.key !== 'ArrowDown' &&
              event.key !== 'ArrowUp'
            )
              return;
            // O passo do teclado é de 5 s, o mesmo dos botões.
            event.preventDefault();
            if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') player?.skipBack();
            else player?.skipForward();
          }}
        />
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[11px] font-medium text-muted-foreground">
        <Clock active={active} ended={ended} />
        <span>{formatDuration(durationMs)}</span>
      </div>
    </div>
  );
}
