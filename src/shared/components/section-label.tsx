import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';

// O rótulo de seção em caixa alta mono das telas de lista (Ouvir, Hoje). `className` ajusta a margem de quem usa.
export function SectionLabel({
  children,
  aside,
  className = 'mt-[22px] mb-2.5',
}: {
  children: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-2 font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase',
        className,
      )}
    >
      <h2 className="m-0 font-[inherit] text-[length:inherit] tracking-[inherit] uppercase">{children}</h2>
      {aside}
    </div>
  );
}
