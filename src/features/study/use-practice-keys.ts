import { useEffect } from 'react';

// Onde as teclas não valem: com Ctrl, Alt ou Meta, em campo de texto e com diálogo ou lista de velocidade aberta.
function blocked(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  const target = event.target;
  if (target instanceof HTMLElement) {
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return true;
  }
  return document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]') !== null;
}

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
    // O botão focado aciona no soltar do espaço: o soltar também é barrado.
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !blocked(event)) event.preventDefault();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [toggle, previous, next, loop, slower, faster]);
}
