// O carimbo desenhado (protótipo `.seal32`): ganho em cor e traço cheio, por ganhar tracejado. Só atributos de SVG e
// classes, sem `style` (a CSP o barra). A Hoje reaproveita.
import { useId } from 'react';
import { ACHIEVEMENTS, type Achievement } from '@/domain/achievements';
import { cn } from '@/shared/lib/utils';
import { categoryOf, STAMPS } from './catalog';

const TILT = ['-rotate-8', 'rotate-5', '-rotate-3', 'rotate-7', '-rotate-6', 'rotate-2', '-rotate-4'];

export function StampSeal({
  item,
  earned,
  className,
  ring = false,
}: {
  item: Achievement;
  earned: boolean;
  // O tamanho.
  className: string;
  // O texto em volta, só nos grandes (de 110 px para cima).
  ring?: boolean;
}) {
  const path = useId();
  const { center, ring: around } = STAMPS[item.key];
  const size = center.length >= 4 ? 'text-[18px]' : center.length === 3 ? 'text-[21px]' : 'text-[26px]';
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={cn(
        'block shrink-0 fill-current',
        TILT[ACHIEVEMENTS.indexOf(item) % TILT.length],
        categoryOf(item)?.color,
        earned ? 'text-[color-mix(in_oklab,var(--c)_70%,var(--foreground))]' : 'text-muted-foreground',
        className,
      )}
    >
      <circle
        cx="50"
        cy="50"
        r="46"
        fill="none"
        stroke="currentColor"
        strokeWidth={earned ? 2.5 : 1.6}
        strokeDasharray={earned ? undefined : '4 4'}
      />
      <circle
        cx="50"
        cy="50"
        r="30"
        className={earned ? 'fill-[color-mix(in_oklab,currentColor_10%,transparent)]' : 'fill-none'}
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray={earned ? undefined : '2 3'}
      />
      {ring && (
        <>
          <path id={path} d="M50,50 m-35,0 a35,35 0 1,1 70,0 a35,35 0 1,1 -70,0" fill="none" />
          <text className="font-mono text-[8.2px] font-semibold tracking-[1.4px]">
            <textPath href={`#${path}`}>{around}</textPath>
          </text>
        </>
      )}
      <text x="50" y={center.length >= 3 ? 57 : 59} textAnchor="middle" className={cn('font-read font-semibold', size)}>
        {center}
      </text>
    </svg>
  );
}
