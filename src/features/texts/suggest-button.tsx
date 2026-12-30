import { Wand } from 'lucide-react';
import { useRef } from 'react';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

export const SUGGEST_ID = 'mark-suggest';

// "Sugerir tempos", com o andamento dentro do próprio botão enquanto calcula.
export function SuggestButton({
  progress,
  disabled,
  onClick,
}: {
  progress: number | undefined;
  disabled: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const calculating = progress !== undefined;
  useCssVar(ref, '--p', `${progress ?? 0}%`);
  return (
    <Button
      ref={ref}
      id={SUGGEST_ID}
      variant="outline"
      className={cn(
        'min-h-11 max-desk:w-full aria-disabled:opacity-50',
        calculating &&
          'min-w-[190px] cursor-progress tabular-nums bg-[linear-gradient(90deg,var(--muted)_var(--p),var(--card)_var(--p))] hover:bg-[linear-gradient(90deg,var(--muted)_var(--p),var(--card)_var(--p))] aria-disabled:opacity-100',
      )}
      // Desligado, mas com o foco: quem clicou não o perde.
      focusableWhenDisabled
      disabled={disabled || calculating}
      onClick={onClick}
    >
      <Wand aria-hidden />
      {calculating ? `Calculando… ${progress}%` : 'Sugerir tempos'}
    </Button>
  );
}
