import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';

const source = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

type AxeResult = {
  violations: { id: string; help: string; nodes: { target: unknown[]; html: string; failureSummary?: string }[] }[];
};

// Roda o axe no navegador real, com layout e estilos: é a única camada que mede contraste (o happy-dom não mede).
// O evaluate do Playwright não passa pelo CSP da página.
// Com `popupOpen`, a regra "region" não vale: o menu e o diálogo (Base UI) ficam num portal fora dos marcos da página,
// o que é o desenho certo para um popup. O resto (contraste, nomes, papéis) continua cobrado.
// O contraste é medido com a cor de agora: no meio de uma transição (o "Salvar" que passa de contorno a principal) a cor
// é uma mistura que não existe em repouso. Por isso a medição espera não haver animação ou transição em andamento.
// Animação infinita (spinner) não conta, senão a espera nunca acabaria.
export async function animationsSettled(page: Page) {
  await page.waitForFunction(
    () =>
      document.getAnimations().every((animation) => {
        if (animation.playState !== 'running') return true;
        return animation.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY;
      }),
    undefined,
    { polling: 'raf' },
  );
}

export async function axeViolations(page: Page, options: { popupOpen?: boolean } = {}): Promise<string[]> {
  await animationsSettled(page);
  await page.evaluate(source);
  const result = await page.evaluate(
    (popupOpen) =>
      (window as unknown as { axe: { run: (context: unknown, options: unknown) => Promise<AxeResult> } }).axe.run(
        document,
        popupOpen ? { rules: { region: { enabled: false } } } : {},
      ),
    options.popupOpen === true,
  );
  return result.violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} (${violation.nodes.map((node) => `${node.target.join(' ')} ${node.html.slice(0, 80)} ${node.failureSummary?.replace(/\s+/g, ' ').slice(0, 160) ?? ''}`).join(' | ')})`,
  );
}
