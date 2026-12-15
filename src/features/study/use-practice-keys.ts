import { useEffect } from 'react';
import { keysBlocked, swallowSpaceRelease } from '@/shared/lib/keys-blocked';

// Além dos diálogos, a lista de velocidade aberta também barra as teclas.
const MENU = '[role="menu"]';
const blocked = (event: KeyboardEvent) => keysBlocked(event, MENU);

type Keys = {
  toggle: () => void;
  previous: () => void;
  next: () => void;
  loop: () => void;
  slower: () => void;
  faster: () => void;
};

function actionFor(event: KeyboardEvent, keys: Keys): (() => void) | undefined {
  if (event.code === 'Space') return keys.toggle;
  switch (event.key) {
    case 'ArrowLeft':
      return keys.previous;
    case 'ArrowRight':
      return keys.next;
    case 'r':
    case 'R':
      return keys.loop;
    case '-':
      return keys.slower;
    // `+` pede Shift no teclado comum; `=` é a mesma tecla sem ele.
    case '+':
    case '=':
      return keys.faster;
    default:
      return undefined;
  }
}

// Espaço toca e pausa onde quer que esteja o foco (o botão focado não é acionado por ele); Enter fica com o botão focado.
export function usePracticeKeys(keys: Keys) {
  const { toggle, previous, next, loop, slower, faster } = keys;
  useEffect(() => {
    const all = { toggle, previous, next, loop, slower, faster };
    const down = (event: KeyboardEvent) => {
      if (blocked(event)) return;
      const act = actionFor(event, all);
      if (act === undefined) return;
      event.preventDefault();
      // Segurar a tecla repete o evento: conta uma vez só.
      if (!event.repeat) act();
    };
    const up = (event: KeyboardEvent) => swallowSpaceRelease(event, MENU);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [toggle, previous, next, loop, slower, faster]);
}
