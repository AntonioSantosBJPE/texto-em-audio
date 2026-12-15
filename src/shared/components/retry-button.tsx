import type { ComponentProps } from 'react';
import { Button } from '@/shared/ui/button';

// O "Tentar de novo" de toda falha. A altura de toque (e o que mais a barra pede) vem por `className`, porque cada barra do
// protótipo tem a sua forma; `ref`, `onFocus`/`onBlur` e `data-*` seguem para o botão, de quem cuida do foco.
export function RetryButton({
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'variant' | 'size' | 'children'>) {
  return (
    <Button variant="outline" size="sm" className={className} {...props}>
      Tentar de novo
    </Button>
  );
}
