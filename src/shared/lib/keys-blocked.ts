const DIALOGS = '[role="dialog"],[role="alertdialog"]';

// Onde os atalhos de tecla não valem: com Ctrl, Alt ou Meta, em campo de texto e com diálogo aberto. `extraSelector`
// acrescenta outros elementos que também os barram (a tela diz quais).
export function keysBlocked(event: KeyboardEvent, extraSelector?: string): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  const target = event.target;
  if (target instanceof HTMLElement) {
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return true;
  }
  return document.querySelector(extraSelector === undefined ? DIALOGS : `${DIALOGS},${extraSelector}`) !== null;
}

// O botão focado aciona no soltar do espaço: o soltar também é barrado (salvo onde as teclas não valem).
export function swallowSpaceRelease(event: KeyboardEvent, extraSelector?: string): void {
  if (event.code === 'Space' && !keysBlocked(event, extraSelector)) event.preventDefault();
}
