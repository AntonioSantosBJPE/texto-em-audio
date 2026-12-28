import type { ReactNode } from 'react';

// Aviso que chega com a tela já lida: flutua no pé da área do pai (que é `relative`), sem empurrar o conteúdo.
export function FloatingNotice({ children }: { children: ReactNode }) {
  return <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 *:pointer-events-auto">{children}</div>;
}
