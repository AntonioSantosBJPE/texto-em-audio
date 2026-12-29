import { usePlayerPosition } from '@/shared/audio/use-player';
import { ProgressBar } from '@/shared/components/progress-bar';
import { cn } from '@/shared/lib/utils';

// Quanto do trecho já tocou, como no protótipo: vazia parada.
export function ClipBar({
  playing,
  startMs,
  endMs,
  className,
}: {
  playing: boolean;
  startMs: number;
  endMs: number;
  className?: string;
}) {
  const position = usePlayerPosition(100);
  const length = endMs - startMs;
  return (
    <ProgressBar
      aria-hidden
      max={length}
      value={playing ? Math.min(length, Math.max(0, position - startMs)) : 0}
      className={cn(
        'h-[3px] w-40 [&::-moz-progress-bar]:bg-[var(--phase-praticar)] [&::-webkit-progress-value]:bg-[var(--phase-praticar)]',
        className,
      )}
    />
  );
}
