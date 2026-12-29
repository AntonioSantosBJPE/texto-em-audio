import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from './cards-test-utils';
import { hardList, hardRow } from './hard-test-utils';

const server = vi.hoisted(() => ({ getHardSentences: vi.fn(), getHardCount: vi.fn(), recordReview: vi.fn() }));
vi.mock('./cards.server', () => server);

const chunk = vi.hoisted(() => ({ asked: 0 }));
vi.mock('./load-hard', async (importOriginal) => {
  chunk.asked += 1;
  return await importOriginal();
});

afterEach(cleanup);

describe('4.4 C-06: a lista aberta direto', () => {
  it('pede o código do loader, que no navegador não rodou', async () => {
    server.getHardSentences.mockResolvedValue(hardList([hardRow(0)]));
    // Aberta direto ou recarregada, quem leu a lista foi o servidor: o navegador não roda o loader.
    const { Route } = await import('@/routes/_authed/cards.dificeis');
    (Route.options as { loader?: unknown }).loader = undefined;
    await renderRoute('/cards/dificeis');
    await screen.findByText('Sentence number 0.');
    await waitFor(() => expect(chunk.asked).toBe(1));
  });
});
