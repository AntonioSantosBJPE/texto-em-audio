import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/shared/lib/utils';
import { Input } from '@/shared/ui/input';
import { Textarea } from '@/shared/ui/textarea';

export const MEANING_SAVE_DELAY_MS = 500;

type Pending = { text: string; saved: string; save: (value: string) => void };

// Campo que se salva sozinho (significado e anotação): meio segundo depois da última tecla, ao sair do campo, ao
// desmontar, ao trocar de palavra e ao fechar a página. `value` é o valor vivo (servidor mais o que espera).
export function MeaningField({
  term,
  value,
  onSave,
  maxLength,
  label,
  multiline = false,
  placeholder,
  className,
}: {
  term: string;
  value: string;
  onSave: (value: string) => void;
  maxLength: number;
  label: string;
  multiline?: boolean;
  placeholder?: string | undefined;
  className?: string | undefined;
}) {
  // Enquanto se digita vale o rascunho, que é de uma palavra só.
  const [draft, setDraft] = useState<{ term: string; text: string } | null>(null);
  const pending = useRef<Pending | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const waiting = pending.current;
    pending.current = null;
    if (waiting === null) return;
    const text = waiting.text.trim();
    if (text !== waiting.saved) waiting.save(text);
  }, []);

  // A limpeza roda ao trocar de palavra e ao desmontar, com a gravação da palavra que foi digitada.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `term` é o que dispara a gravação do anterior
  useEffect(() => () => flush(), [term, flush]);

  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [flush]);

  const Field = multiline ? Textarea : Input;
  return (
    <Field
      aria-label={label}
      value={draft?.term === term ? draft.text : value}
      maxLength={maxLength}
      placeholder={placeholder}
      className={cn(!multiline && 'font-read text-[17px] max-desk:min-h-11', className)}
      onChange={(event) => {
        const text = event.target.value;
        setDraft({ term, text });
        pending.current = { text, saved: value, save: onSave };
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, MEANING_SAVE_DELAY_MS);
      }}
      onBlur={() => {
        flush();
        setDraft(null);
      }}
    />
  );
}
