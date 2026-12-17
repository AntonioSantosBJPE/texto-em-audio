import type { Page } from '@playwright/test';
import { addListens, setPhase } from './db';
import { patchText } from './study';
import { createText } from './texts';

// Apoio dos e2e da Hoje: textos da conta com a fase e a última escuta pedidas (a mais recente ganha o destaque).
export type TodayTextSpec = {
  title: string;
  phase?: string;
  // Escutas gravadas; a mais recente há `minutesAgo` min (a "última vez estudado" do texto).
  listens?: number;
  minutesAgo?: number;
  archived?: boolean;
};

export async function makeTodayTexts(page: Page, specs: TodayTextSpec[]) {
  for (const spec of specs) {
    // biome-ignore lint/performance/noAwaitInLoops: o cadastro usa a mesma tela, um texto por vez
    await createText(page, spec.title);
    if (spec.phase !== undefined) await setPhase(spec.title, spec.phase);
    if (spec.listens !== undefined) await addListens(spec.title, spec.listens, spec.minutesAgo ?? 5);
    if (spec.archived === true) await patchText(spec.title, { archived: true });
  }
}

// O cabeçalho "Quarta · 9 de dezembro" (D9): dia da semana sem "-feira", maiúscula, dia e mês por extenso.
export const HEADING_PATTERN = /^(Domingo|Segunda|Terça|Quarta|Quinta|Sexta|Sábado) · \d{1,2} de [a-zç]+$/;
