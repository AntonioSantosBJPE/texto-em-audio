import { Check } from 'lucide-react';

// Região viva sempre presente (leitor de tela só anuncia o que muda dentro de uma região que já existia).
export function SavedNotice({ visible }: { visible: boolean }) {
  return (
    <span role="status" className="flex items-center gap-1.5 font-mono text-xs font-medium text-phase-dominar">
      {visible && (
        <>
          <Check aria-hidden className="size-3.5" />
          <span className="desk:hidden">Salvo</span>
          <span className="hidden desk:inline">Alterações salvas</span>
        </>
      )}
    </span>
  );
}
