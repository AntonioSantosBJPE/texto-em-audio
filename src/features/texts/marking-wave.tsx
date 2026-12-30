import { useMemo, useRef } from 'react';
import { isMarked, type Timed } from '@/domain/marking';
import { usePlayerPosition } from '@/shared/audio/use-player';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import type { SentenceItem } from './editor-model';
import { Bars, wavePath } from './wave-slider';

// A onda só mostra o andamento (quem marca é o botão): só este pedaço acompanha a posição, por variável de CSS, sem
// redesenhar a tela.
export function MarkWave({
  peaks,
  durationMs,
  className,
}: {
  peaks: readonly number[];
  durationMs: number;
  className?: string;
}) {
  const position = usePlayerPosition(100);
  const path = useMemo(() => wavePath(peaks), [peaks]);
  const root = useRef<HTMLDivElement>(null);
  useCssVar(root, '--p', `${durationMs > 0 ? (Math.min(position, durationMs) / durationMs) * 100 : 0}%`);
  return (
    <div
      ref={root}
      className="relative block w-full after:pointer-events-none after:absolute after:-top-0.5 after:-bottom-0.5 after:left-[var(--p,0%)] after:w-0.5 after:rounded-sm after:bg-foreground after:content-['']"
    >
      <Bars path={path} className={cn('block h-[72px] w-full text-foreground/38', className)} />
      <Bars
        path={path}
        className={cn(
          'absolute inset-0 block h-[72px] w-full text-primary [clip-path:inset(0_calc(100%-var(--p,0%))_0_0)]',
          className,
        )}
      />
    </div>
  );
}

const STRIP_WIDTH = 1000;

// A faixa das frases marcadas, embaixo da onda: um traço por frase, sem `style=` (a CSP barra), em SVG.
export function MarkStrip({
  sentences,
  durationMs,
}: {
  sentences: readonly (Timed & Pick<SentenceItem, 'timing'>)[];
  durationMs: number;
}) {
  const bars = useMemo(
    () =>
      durationMs <= 0
        ? []
        : sentences.flatMap((sentence, index) =>
            isMarked(sentence)
              ? [
                  {
                    index,
                    check: sentence.timing === 'check',
                    x: (sentence.startMs / durationMs) * STRIP_WIDTH,
                    width: ((sentence.endMs - sentence.startMs) / durationMs) * STRIP_WIDTH,
                  },
                ]
              : [],
          ),
    [sentences, durationMs],
  );
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${STRIP_WIDTH} 8`}
      preserveAspectRatio="none"
      className="mt-2 block h-2 w-full rounded bg-muted"
    >
      {bars.map((bar) => (
        <rect
          key={bar.index}
          x={bar.x}
          width={Math.max(0, bar.width - 2)}
          height={8}
          className={bar.check ? 'fill-phase-praticar' : 'fill-phase-dominar'}
        />
      ))}
    </svg>
  );
}
