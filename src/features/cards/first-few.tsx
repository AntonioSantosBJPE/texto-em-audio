import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '@/shared/ui/button';

const SHOWN = 5;

// Os 5 primeiros textos à vista e "Ver todos os N textos". O botão some: o foco segue, uma vez só, para o primeiro que
// apareceu (`idOf` é o `id` do que recebe o foco nele).
export function FirstFew<T>({
  items,
  idOf,
  children,
}: {
  items: readonly T[];
  idOf: (item: T) => string;
  children: (visible: readonly T[]) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const target = useRef('');
  useEffect(() => {
    if (all) document.getElementById(target.current)?.focus();
  }, [all]);
  const hidden = items[SHOWN];
  const showAll = () => {
    if (hidden !== undefined) target.current = idOf(hidden);
    setAll(true);
  };
  return (
    <>
      {children(all ? items : items.slice(0, SHOWN))}
      {!all && items.length > SHOWN && (
        <Button variant="ghost" className="mt-1.5 min-h-11 w-full" onClick={showAll}>
          Ver todos os {items.length} textos
        </Button>
      )}
    </>
  );
}
