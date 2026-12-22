// Ponto de registro da conferência da sessão: uma feature não importa outra, e quem percebe o 401 (o middleware das
// server functions) não é quem sabe conferir (`features/auth`). A casca registra, e só no navegador; sem registro (SSR,
// `/login`) o pedido não faz nada.
let check: (() => Promise<void>) | null = null;

export function registerSessionCheck(next: () => Promise<void>): void {
  check = next;
}

export function requestSessionCheck(): Promise<void> {
  return check?.() ?? Promise.resolve();
}
