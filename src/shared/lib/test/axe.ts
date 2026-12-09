import axe from 'axe-core';

// Contraste não é medido no happy-dom (sem layout nem estilos computados); fica para as capturas.
export async function axeViolations(container: Element): Promise<string[]> {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  return result.violations.map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length})`);
}
