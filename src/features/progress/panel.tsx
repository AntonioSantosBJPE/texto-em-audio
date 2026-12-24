import { type ReactNode, useId } from 'react';
import { cn } from '@/shared/lib/utils';

// O cartão de cada bloco: título, o que vem à direita dele e o conteúdo.
export function Panel({
  title,
  aside,
  className,
  children,
}: {
  title: string;
  aside?: ReactNode;
  className?: string | undefined;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'flex min-w-0 flex-col rounded-[14px] border border-border bg-card p-3.5 desk:px-[18px] desk:py-4',
        className,
      )}
    >
      <div className="mb-3 flex min-h-7 flex-wrap items-center justify-between gap-2.5">
        <h2 id={id} className="text-sm font-semibold">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export const ASIDE_TEXT = 'font-mono text-[11.5px] font-medium text-muted-foreground';

// Gráfico sem dado: diz o que falta, sem eixo solto (D19).
export function Missing({ children }: { children: ReactNode }) {
  return (
    <p className="grid min-h-[120px] flex-1 place-content-center text-center text-[13.5px] text-muted-foreground">
      {children}
    </p>
  );
}
