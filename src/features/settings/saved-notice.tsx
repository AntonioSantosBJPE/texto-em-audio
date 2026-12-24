import { Check } from 'lucide-react';
import { cn } from '@/shared/lib/utils';

const INK = 'text-[color-mix(in_oklab,var(--phase-dominar)_90%,var(--foreground))] dark:text-phase-dominar';

// Região viva sempre presente (leitor de tela só anuncia o que muda dentro de uma região que já existia).
export function SavedNotice({ visible }: { visible: boolean }) {
  return (
    <span role="status" className="flex items-center gap-1.5 font-mono text-xs font-medium text-phase-dominar">
      {visible && (
        <>
          <Check aria-hidden className="size-3.5" />
          {/* No claro a cor da fase fica em 4,3:1 no texto; misturada com a tinta passa de 4,5:1. */}
          <span className={cn('desk:hidden', INK)}>Salvo</span>
          <span className={cn('hidden desk:inline', INK)}>Alterações salvas</span>
        </>
      )}
    </span>
  );
}
