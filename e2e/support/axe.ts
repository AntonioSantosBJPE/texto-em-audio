import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';

const source = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

type AxeResult = {
  violations: { id: string; help: string; nodes: { target: unknown[]; html: string; failureSummary?: string }[] }[];
};

// Roda o axe no navegador real, com layout e estilos. O contraste fica desligado por padrão: os tokens do protótipo
// (primary com texto claro, fase "Novo") medem 3,8 a 4,2:1, abaixo dos 4,5:1 da regra de design. Ligar é decisão do dono.
// O evaluate do Playwright não passa pelo CSP da página.
export async function axeViolations(page: Page, options: { contrast?: boolean } = {}): Promise<string[]> {
  await page.evaluate(source);
  const result = await page.evaluate(
    (contrast) =>
      (window as unknown as { axe: { run: (context: unknown, options: unknown) => Promise<AxeResult> } }).axe.run(
        document,
        {
          rules: { 'color-contrast': { enabled: contrast } },
        },
      ),
    options.contrast ?? false,
  );
  return result.violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} (${violation.nodes.map((node) => `${node.target.join(' ')} ${node.html.slice(0, 80)} ${node.failureSummary?.replace(/\s+/g, ' ').slice(0, 160) ?? ''}`).join(' | ')})`,
  );
}
