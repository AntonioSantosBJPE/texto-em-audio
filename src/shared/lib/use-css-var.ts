import { type RefObject, useLayoutEffect } from 'react';

// Valor que muda sem parar (posição do áudio) vai para o CSS por variável. É aplicado pelo CSSOM, não por `style=`: o
// atributo vindo do HTML do servidor seria barrado pela CSP (`style-src 'self'`).
export function useCssVar(ref: RefObject<HTMLElement | null>, name: `--${string}`, value: string): void {
  useLayoutEffect(() => {
    ref.current?.style.setProperty(name, value);
  }, [ref, name, value]);
}
