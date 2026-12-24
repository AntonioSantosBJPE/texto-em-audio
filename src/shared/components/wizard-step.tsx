import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';

// Um passo da barra do cadastro: os três do editor e o do vocabulário, que mora em outra tela.
export function StepButton({
  id,
  number,
  current,
  done,
  disabled,
  title,
  caption,
  onClick,
}: {
  id: string;
  number: number;
  current: boolean;
  // Mostra ✓ no lugar do número (o passo 4 não sabe as contagens dos outros).
  done?: boolean;
  disabled?: boolean;
  title: string;
  caption?: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      id={id}
      type="button"
      disabled={disabled}
      aria-current={current ? 'step' : undefined}
      className={cn(
        'flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-[5px] rounded-xl border border-border bg-card p-2 text-left max-desk:min-h-11 desk:flex-row desk:items-center desk:gap-2.5 desk:px-3 desk:py-2.5 disabled:cursor-default disabled:opacity-65',
        current && 'border-foreground',
      )}
      onClick={onClick}
    >
      <span
        aria-hidden
        className={cn(
          'grid size-[22px] flex-none place-items-center rounded-full border-[1.5px] border-border font-mono text-[11px] font-semibold text-muted-foreground desk:size-[26px] desk:text-xs',
          current && 'border-foreground bg-foreground text-background',
        )}
      >
        {done === true ? '✓' : number}
      </span>
      <span className="min-w-0">
        <b className="block min-h-[2.4em] text-[12.5px] leading-[1.2] font-semibold desk:min-h-0 desk:text-sm desk:leading-normal">
          {title}
        </b>
        {caption !== undefined && (
          <small className="font-mono text-[10px] font-medium whitespace-nowrap text-muted-foreground desk:text-[11px]">
            {caption}
          </small>
        )}
      </span>
    </button>
  );
}
