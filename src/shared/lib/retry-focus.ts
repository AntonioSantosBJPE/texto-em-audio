// "Tentar de novo" cujo botão sai de cena (a tela volta ao esqueleto, o aviso some): sem isto o foco cai no body. Só age se o
// foco estava no botão e a pessoa não foi a outro lugar. Fica no botão (o mesmo ou o da nova falha, achado por `again`) ou,
// dando certo, vai para a região da tela. Um acionamento por vez.
const running = new WeakSet<HTMLElement>();

export async function retryKeepingFocus(
  button: HTMLElement,
  run: () => unknown,
  again: string,
  // O player não devolve promessa e pode falhar depois: espera-se a falha voltar, até a pessoa fazer outra coisa.
  { late = false } = {},
): Promise<void> {
  if (running.has(button)) return;
  running.add(button);
  const held = document.activeElement === button;
  const moved = new AbortController();
  let left = false;
  const leave = (event: Event) => {
    if (event.target !== button) left = true;
  };
  if (held) {
    document.addEventListener('focusin', leave, { signal: moved.signal });
    document.addEventListener('pointerdown', leave, { signal: moved.signal });
    // Ainda na página depois da troca (a remoção é síncrona): o foco saiu de propósito.
    button.addEventListener(
      'focusout',
      () =>
        queueMicrotask(() => {
          if (button.isConnected) left = true;
        }),
      { signal: moved.signal },
    );
  }
  try {
    await run();
    // A tela é redesenhada depois de a promessa resolver.
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    moved.abort();
    running.delete(button);
  }
  const loose = document.activeElement === null || document.activeElement === document.body;
  if (!held || left || button.isConnected || !loose) return;
  const next = document.querySelector<HTMLElement>(again);
  if (next !== null) return next.focus();
  const region = document.querySelector('main');
  if (region === null) return;
  if (!region.hasAttribute('tabindex')) region.tabIndex = -1;
  region.focus();
  if (late) focusWhenItReturns(region, again);
}

function focusWhenItReturns(region: HTMLElement, again: string): void {
  const stop = new AbortController();
  const observer = new MutationObserver(() => {
    const next = document.querySelector<HTMLElement>(again);
    if (next === null) return;
    stop.abort();
    if (document.activeElement === region) next.focus();
  });
  stop.signal.addEventListener('abort', () => observer.disconnect());
  observer.observe(document.body, { childList: true, subtree: true });
  for (const type of ['focusin', 'pointerdown', 'keydown']) {
    document.addEventListener(type, () => stop.abort(), { signal: stop.signal });
  }
}
