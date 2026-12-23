import type { ReactNode } from 'react';
import { ChoiceRow } from '@/shared/components/choice-row';

export type PickOption = { value: string; label: ReactNode; detail: ReactNode; checked: boolean };

// A lista de marcar dos cards (protótipo, `.pick`): um por linha, com o número à direita.
export function PickList({
  legend,
  type,
  name,
  items,
  onChange,
}: {
  legend: string;
  type: 'radio' | 'checkbox';
  name: string;
  items: readonly PickOption[];
  onChange: (value: string, checked: boolean) => void;
}) {
  return (
    <fieldset className="m-0 mt-2 grid min-w-0 gap-1.5 border-0 p-0">
      <legend className="sr-only">{legend}</legend>
      {items.map((item) => (
        <ChoiceRow
          key={item.value}
          id={`${name}-${item.value}`}
          type={type}
          name={name}
          checked={item.checked}
          onChange={(checked) => onChange(item.value, checked)}
          className="min-w-0 border border-border bg-card px-3"
          inputClassName="size-4 accent-foreground"
        >
          <span className="min-w-0 flex-1 truncate font-read text-[15px] font-medium">{item.label}</span>
          <span className="font-mono text-[11.5px] font-medium text-muted-foreground">{item.detail}</span>
        </ChoiceRow>
      ))}
    </fieldset>
  );
}
