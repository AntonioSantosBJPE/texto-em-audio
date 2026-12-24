import { Check } from 'lucide-react';
import type { WordStatus } from '@/domain/words/count';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { cn } from '@/shared/lib/utils';
import { WORD_STATUS_NAMES } from '@/shared/lib/word-colors';
import { Button } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';

const STATUSES: readonly WordStatus[] = ['new', 'learning', 'known', 'ignored'];
const KEYS: Partial<Record<WordStatus, string>> = { known: 'k', learning: 'a', ignored: 'i' };

// Os atalhos ficam num componente à parte: só existem quando a tela os pede.
function Shortcuts({ onChange }: { onChange: (status: WordStatus) => void }) {
  useFocusKeys({ k: () => onChange('known'), a: () => onChange('learning'), i: () => onChange('ignored') });
  return null;
}

// Os quatro status de uma palavra: em duas colunas; `className` troca a grade (o detalhe usa uma linha).
export function StatusChoice({
  value,
  onChange,
  keys = false,
  className,
}: {
  value: WordStatus;
  onChange: (status: WordStatus) => void;
  // Liga K (conhecida), A (aprendendo) e I (ignorada), que não valem em campo de texto nem com diálogo aberto.
  keys?: boolean;
  className?: string | undefined;
}) {
  return (
    <fieldset aria-label="Status" className={cn('grid grid-cols-2 gap-1.5', className)}>
      {keys && <Shortcuts onChange={onChange} />}
      {STATUSES.map((status) => (
        <Button
          key={status}
          type="button"
          variant="outline"
          aria-pressed={value === status}
          aria-keyshortcuts={keys ? KEYS[status] : undefined}
          onClick={() => onChange(status)}
          className="min-w-0 gap-1.5 px-1 text-[13px] max-desk:min-h-11 aria-pressed:border-2 aria-pressed:border-foreground aria-pressed:bg-muted"
        >
          {value === status && <Check aria-hidden />}
          {WORD_STATUS_NAMES[status]}
          {keys && KEYS[status] !== undefined && (
            <Kbd aria-hidden className="uppercase max-desk:hidden">
              {KEYS[status]}
            </Kbd>
          )}
        </Button>
      ))}
    </fieldset>
  );
}
