import { useEffect } from 'react';
import { keysBlocked, swallowSpaceRelease } from '@/shared/lib/keys-blocked';

const blocked = (event: KeyboardEvent) => keysBlocked(event);

type Keys = { listen: () => void; reveal: () => void; previous: () => void; next: () => void };

// Espaço ouve onde quer que esteja o foco; `←` e `→` trocam de frase; `T` mostra ou esconde a tradução. O Enter fica com o
// botão focado (comportamento do navegador): aqui ele não é tocado.
export function useUnravelKeys({ listen, reveal, previous, next }: Keys) {
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (blocked(event)) return;
      const act = event.code === 'Space' ? listen : actionFor(event.key, { reveal, previous, next });
      if (act === undefined) return;
      // Sem isto o espaço também clicaria no botão que tem o foco.
      event.preventDefault();
      // Segurar a tecla repete o evento: conta uma vez só.
      if (!event.repeat) act();
    };
    const up = (event: KeyboardEvent) => swallowSpaceRelease(event);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [listen, reveal, previous, next]);
}

function actionFor(key: string, keys: Omit<Keys, 'listen'>): (() => void) | undefined {
  if (key === 'ArrowLeft') return keys.previous;
  if (key === 'ArrowRight') return keys.next;
  if (key.toLowerCase() === 't') return keys.reveal;
  return undefined;
}
