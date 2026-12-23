import type { ReactNode } from 'react';

export type Pick = { value: string; label: ReactNode; detail: ReactNode; checked: boolean };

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
  items: readonly Pick[];
  onChange: (value: string, checked: boolean) => void;
}) {
  return (
    <fieldset className="m-0 mt-2 grid min-w-0 gap-1.5 border-0 p-0">
      <legend className="sr-only">{legend}</legend>
      {items.map((item) => (
        <label
          key={item.value}
          htmlFor={`${name}-${item.value}`}
          className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-[10px] border border-border bg-card px-3 py-2"
        >
          <input
            id={`${name}-${item.value}`}
            type={type}
            name={name}
            checked={item.checked}
            onChange={(event) => onChange(item.value, event.target.checked)}
            className="size-4 shrink-0 cursor-pointer accent-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
          <span className="min-w-0 flex-1 truncate font-read text-[15px] font-medium">{item.label}</span>
          <span className="font-mono text-[11.5px] font-medium text-muted-foreground">{item.detail}</span>
        </label>
      ))}
    </fieldset>
  );
}
