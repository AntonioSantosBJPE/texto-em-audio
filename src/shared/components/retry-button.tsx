import type { ComponentProps } from 'react';
import { Button } from '@/shared/ui/button';

// O "Tentar de novo" de toda falha. A altura de toque (e o que mais a barra pede) vem por `className`, porque cada barra do
// protótipo tem a sua forma; `ref`, `onFocus`/`onBlur` e `data-*` seguem para o botão, de quem cuida do foco. O estado
// recolhido do player só cabe um ícone: aí `variant`, `size` e `children` vêm de quem usa, com o `aria-label`.
export function RetryButton({
  variant = 'outline',
  size = 'sm',
  children = 'Tentar de novo',
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button variant={variant} size={size} {...props}>
      {children}
    </Button>
  );
}
