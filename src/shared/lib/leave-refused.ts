// A pessoa preferiu ficar na tela que perguntou antes de sair. O roteador não avisa quem pediu a navegação (a promessa dela
// só termina numa próxima que se confirme), e quem pede e quem pergunta são features diferentes: este é o ponto de encontro.
const waiting = new Set<() => void>();

export function nextLeaveRefused(): Promise<void> {
  return new Promise((resolve) => {
    waiting.add(resolve);
  });
}

export function reportLeaveRefused(): void {
  const resolvers = [...waiting];
  waiting.clear();
  for (const resolve of resolvers) resolve();
}
