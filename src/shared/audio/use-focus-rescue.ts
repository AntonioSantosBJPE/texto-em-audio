import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

// Quando a falha chega e o controle que tinha o foco sai de cena, o foco cai no body. O Chrome ainda dispara o `focusout`
// na remoção (com o elemento ligado à página); os outros navegadores nem isso. Por isso guarda-se o último elemento com
// foco dentro de `root`: se ao fim da troca ele já não está na página e o foco está no body, o foco vai para o alvo.
// Quem tirou o foco de propósito (clicou fora, foi a outro campo) deixa o elemento ligado: não se mexe, nunca se rouba.
export function useFocusRescue(
  root: RefObject<HTMLElement | null>,
  trigger: string | null,
  target: (trigger: string) => HTMLElement | null,
): void {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const el = event.target;
      last.current = el instanceof Element && root.current?.contains(el) ? el : null;
    };
    const onFocusOut = (event: FocusEvent) => {
      const left = event.target;
      // Depois da troca da tela (a remoção é síncrona): ainda ligado à página é um foco que saiu de verdade.
      queueMicrotask(() => {
        if (last.current === left && last.current?.isConnected) last.current = null;
      });
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, [root]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: só a chegada do gatilho conta; `target` e `root` são estáveis na prática
  useLayoutEffect(() => {
    if (trigger === null) return;
    const active = document.activeElement;
    const gone = last.current !== null && !last.current.isConnected;
    // Antes do `focus()`: o novo foco se registra de novo e a troca seguinte também o resgata.
    last.current = null;
    if (gone && (active === null || active === document.body)) target(trigger)?.focus();
  }, [trigger]);
}
