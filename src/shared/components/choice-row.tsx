import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';

// Uma linha de marcar: a caixa (ou rádio) e o que descreve a opção, tudo clicável. A caixa é a nativa: a do Base UI
// (`shared/ui/checkbox`) traz um `style` no HTML do servidor, que a CSP (`style-src 'self'`) barra.
export function ChoiceRow({
  id,
  type,
  name,
  checked,
  onChange,
  className,
  inputClassName,
  children,
}: {
  id: string;
  type: 'radio' | 'checkbox';
  name?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className: string;
  inputClassName: string;
  children: ReactNode;
}) {
  return (
    <label htmlFor={id} className={cn('flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg py-2', className)}>
      <input
        id={id}
        type={type}
        name={name}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className={cn(
          'shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',
          inputClassName,
        )}
      />
      {children}
    </label>
  );
}
