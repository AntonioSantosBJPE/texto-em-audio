import type { Page } from '@playwright/test';
import { login } from './auth';
import { expect } from './fixtures';
import { type Seeded, type SeedHistory, seedHistory, type Zone } from './progress';

// Apoio dos e2e da meta na Hoje (spec 3.2): o histórico semeado no banco e o relógio do aparelho numa hora escolhida.
// Só o aparelho muda de hora; o servidor segue no relógio real, no mesmo dia (o fuso semeado está longe da meia-noite).
const OFFSET_HOURS: Record<Zone, number> = {
  'America/Noronha': 2,
  'America/Recife': 3,
  'America/Manaus': 4,
  'America/Rio_Branco': 5,
};

// Ofensiva de `streak` dias até ontem, meta de 20 min e `today` minutos hoje. `audio` dá ao concluído um áudio pronto.
export function goalHistory({
  streak,
  today = 0,
  concluded = true,
}: {
  streak: number;
  today?: number;
  concluded?: boolean;
}): SeedHistory {
  return {
    texts: [
      concluded
        ? { title: 'Meta Concluído', phase: 'done', audioMs: 60_000 }
        : { title: 'Meta Praticando', phase: 'practicing', audioMs: 60_000 },
    ],
    sessions: [
      ...(today > 0 ? [{ daysAgo: 0, minutes: today }] : []),
      ...Array.from({ length: streak }, (_, index) => ({ daysAgo: index + 1, minutes: 20 })),
    ],
    goal: 20,
  };
}

// O instante, no dia semeado, em que o relógio da conta marca `time` ("19:59").
export function instantAt(seeded: Seeded, time: string): Date {
  return new Date(Date.parse(`${seeded.today}T${time}:00Z`) + OFFSET_HOURS[seeded.timezone] * 3_600_000);
}

export const goalRegion = (page: Page) => page.getByRole('progressbar', { name: 'Meta do dia' });
export const goalBand = (page: Page) => page.getByRole('status').filter({ hasText: 'Meta de hoje batida' });
export const riskNotice = (page: Page) => page.getByRole('region', { name: 'Ofensiva em risco' });

// Semeia, acerta o relógio do aparelho (antes de qualquer carga) e abre a Hoje.
export async function openTodayAt(page: Page, history: SeedHistory, time: string) {
  const seeded = await seedHistory(history);
  await page.clock.install({ time: instantAt(seeded, time) });
  await login(page);
  await page.goto('/');
  await expect(goalRegion(page)).toBeVisible();
  // O aviso e a faixa vêm num pedaço à parte.
  await page.waitForLoadState('networkidle');
  return seeded;
}
