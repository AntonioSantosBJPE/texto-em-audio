import type { Page } from '@playwright/test';
import type { SeedHistory } from './progress';

// Apoio dos e2e dos carimbos (spec 3.2). O histórico abaixo ganha três marcos pela conferência do app: sete dias de
// ofensiva (hoje), cem escutas (há 3 dias) e a primeira revisão (há 10 dias). Com 'computed' eles ficam por ver.
export function threeStampsHistory(stamps: 'computed' | 'seen' = 'computed'): SeedHistory {
  return {
    texts: [{ title: 'Carimbo Base', phase: 'practicing' }],
    sessions: Array.from({ length: 7 }, (_, daysAgo) => ({ daysAgo, minutes: 20 })),
    listens: [{ daysAgo: 3, text: 'Carimbo Base', count: 100 }],
    cards: [{ text: 'Carimbo Base', scheduledDays: 3, answers: [{ daysAgo: 10, rating: 3 }] }],
    goal: 20,
    ...(stamps === 'computed' && { stamps }),
  };
}

export const stampDialog = (page: Page, name: string) => page.getByRole('dialog', { name });
export const lastStamp = (page: Page) => page.getByRole('region', { name: 'Último carimbo' });
export const nextStamp = (page: Page) => page.getByRole('region', { name: 'Rumo ao próximo carimbo' });
export const sideLink = (page: Page, name: 'Hoje' | 'Textos' | 'Progresso') =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name });
