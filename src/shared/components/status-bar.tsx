import { cn } from '@/shared/lib/utils';

export type StatusSegment = { key: string; value: number; className: string };

// Barra dividida por status. Em SVG com atributos, e não `style`: a CSP barra o estilo vindo do HTML do servidor. O que
// ela mostra está escrito ao lado, por isso é decorativa.
export function StatusBar({
  segments,
  total,
  className,
}: {
  segments: readonly StatusSegment[];
  total: number;
  className?: string | undefined;
}) {
  let before = 0;
  return (
    <svg aria-hidden="true" className={cn('h-2 w-full overflow-hidden rounded-full bg-muted', className)}>
      {segments.map(({ key, value, className: fill }) => {
        if (value <= 0 || total <= 0) return null;
        const x = (before / total) * 100;
        before += value;
        return (
          <rect
            key={key}
            data-segment={key}
            x={`${x}%`}
            width={`${(value / total) * 100}%`}
            height="100%"
            strokeWidth="2"
            className={cn('stroke-card', fill)}
          />
        );
      })}
    </svg>
  );
}
