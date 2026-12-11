import { useEffect } from 'react';

// Espaço faz o mesmo que o botão principal e Z desfaz, onde quer que esteja o foco. Não valem com um diálogo aberto, em
// campo de texto nem com Ctrl, Cmd ou Alt.
function blocked(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  const target = event.target;
  if (target instanceof HTMLElement) {
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return true;
  }
  return document.querySelector('[role="dialog"],[role="alertdialog"]') !== null;
}

export function useMarkingKeys({ main, undo }: { main: () => void; undo: () => void }) {
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (blocked(event)) return;
      if (event.code === 'Space') {
        // Sem isto o espaço também clicaria no botão que tem o foco.
        event.preventDefault();
        // Segurar o espaço repete a tecla: conta uma vez só.
        if (!event.repeat) main();
      } else if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (!event.repeat) undo();
      }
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
  }, [main, undo]);
}
