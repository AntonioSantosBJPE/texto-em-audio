import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';

// Aviso que chega com a tela já lida: flutua no pé (ou no topo) da área do pai, que é `relative`, sem empurrar o conteúdo.
// A faixa inteira deixa o ponteiro passar: quem vai dentro põe `pointer-events-auto` na própria caixa, não num invólucro.
export function FloatingNotice({ edge = 'bottom', children }: { edge?: 'top' | 'bottom'; children: ReactNode }) {
  return (
    <div className={cn('pointer-events-none absolute inset-x-0 z-10', edge === 'top' ? 'top-0' : 'bottom-0')}>
      {children}
    </div>
  );
}
