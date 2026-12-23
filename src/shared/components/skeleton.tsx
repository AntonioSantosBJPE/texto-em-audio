import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';

// Tamanho por classe, nunca por `style=`: o atributo vindo do HTML do servidor é barrado pela CSP (`style-src 'self'`).
export function SkeletonBlock({ size }: { size: string }) {
  return <i className={cn('mb-2.5 block rounded-lg bg-muted', size)} />;
}

// Enquanto o dado não chega: o formato da tela, nunca uma página vazia.
export function SkeletonStatus({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className="grid content-start">
      {children}
    </div>
  );
}
