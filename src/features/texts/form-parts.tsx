import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';
import type { SaveStatus } from './use-text-editor';

// .lbl2 do protótipo: rótulo em negrito e dica em mono à direita.
export function FieldLabel({ htmlFor, hint, children }: { htmlFor?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px] font-semibold">
      {htmlFor === undefined ? <span>{children}</span> : <label htmlFor={htmlFor}>{children}</label>}
      {hint !== undefined && (
        <small className="font-mono text-[11.5px] font-medium text-muted-foreground">{hint}</small>
      )}
    </div>
  );
}

export function FieldError({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <p id={id} role="alert" className={cn('mt-1.5 text-[12.5px] font-medium text-destructive', className)}>
      {children}
    </p>
  );
}

// Alvo de toque de 44 px no celular, 40 px (campos) ou 32 px (botões pequenos) no desktop.
export const TOUCH = 'max-desk:min-h-11';

// Caixa de aviso neutra da marcação.
export const MESSAGE =
  'flex items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3 text-sm font-medium';

// A bolinha do estado de gravação, no rodapé.
export const STATUS_DOT: Record<SaveStatus, string> = {
  nothing: 'before:bg-border',
  dirty: 'before:bg-phase-praticar',
  saving: 'before:bg-border',
  saved: 'before:bg-phase-dominar',
  failed: 'before:bg-destructive',
};
