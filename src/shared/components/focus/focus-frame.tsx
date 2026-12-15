import type { ReactNode } from 'react';

// Em modo foco a casca não dá margem: os estados fora da tela de estudo trazem a deles.
export function FocusFrame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[640px] px-4 py-6 desk:py-10">{children}</div>;
}
