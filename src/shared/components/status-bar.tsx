import { useId } from 'react';
import { cn } from '@/shared/lib/utils';

// `hatched` distingue o trecho também por listras, não só pela cor.
export type StatusSegment = { key: string; value: number; className: string; hatched?: boolean };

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
  const stripes = useId();
  let before = 0;
  return (
    <svg aria-hidden="true" className={cn('h-2 w-full overflow-hidden rounded-full bg-muted', className)}>
      {segments.some((segment) => segment.hatched) && (
        <defs>
          <pattern id={stripes} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <rect x="4" width="2" height="6" className="fill-card opacity-40" />
          </pattern>
        </defs>
      )}
      {segments.map(({ key, value, className: fill, hatched }) => {
        if (value <= 0 || total <= 0) return null;
        const x = (before / total) * 100;
        before += value;
        const box = { x: `${x}%`, width: `${(value / total) * 100}%`, height: '100%', strokeWidth: '2' };
        return (
          <g key={key}>
            <rect data-segment={key} {...box} className={cn('stroke-card', fill)} />
            {hatched && <rect data-hatch {...box} fill={`url(#${stripes})`} className="stroke-card" />}
          </g>
        );
      })}
    </svg>
  );
}
