import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { DeckCard, ReviewDeck } from '@/domain/review-queue';
import { NEW_CARD_STATE } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import type { QueuedReview } from '@/shared/review/review-queue';

export function deckCard(overrides: Partial<DeckCard> = {}): DeckCard {
  const reps = overrides.reps ?? 0;
  const reviewed = reps === 0 ? null : '2026-12-20T12:00:00.000Z';
  return {
    ...NEW_CARD_STATE,
    state: reps === 0 ? 0 : 2,
    stability: reps === 0 ? 0 : 3,
    difficulty: reps === 0 ? 0 : 5,
    scheduledDays: reps === 0 ? 0 : 3,
    dueAt: reviewed,
    lastReviewAt: reviewed,
    cardId: newId(),
    sentenceId: newId(),
    textId: newId(),
    variantId: newId(),
    kind: 'reading',
    createdAt: '2026-12-01T12:00:00.000Z',
    sentencePosition: 4,
    archived: false,
    translation: 'Eu sou enfermeiro.',
    original: 'I am a nurse.',
    hasAudio: false,
    startMs: null,
    endMs: null,
    textNumber: 1,
    textTitle: 'Oliver Grant',
    phase: 'practicing',
    ...overrides,
  };
}

export function reviewDeck(cards: DeckCard[] = [], overrides: Partial<ReviewDeck> = {}): ReviewDeck {
  const newCount = cards.filter((card) => card.reps === 0).length;
  return {
    status: 'ok',
    day: '2026-12-23',
    dayStartIso: '2026-12-23T03:00:00.000Z',
    dayEndIso: '2026-12-24T03:00:00.000Z',
    totalCards: cards.length,
    next: null,
    cards,
    newCount,
    reviewCount: cards.length - newCount,
    ...overrides,
  };
}

export function pendingAnswer(card: DeckCard): QueuedReview {
  const at = '2026-12-23T12:00:00.000Z';
  return {
    id: newId(),
    cardId: card.cardId,
    sentenceId: card.sentenceId,
    textId: card.textId,
    kind: card.kind,
    rating: 4,
    round: card.reps,
    reviewedAt: at,
    previousReviewAt: card.lastReviewAt,
    next: { ...NEW_CARD_STATE, dueAt: '2027-01-02T12:00:00.000Z', lastReviewAt: at, state: 2, reps: card.reps + 1 },
  };
}

// A tela montada pela rota de verdade (loader, esqueleto e falha). O teste precisa de `vi.mock('./cards.server')`.
export async function renderRoute(path: '/cards' | '/cards/revisar', userId = newId()) {
  const { Route } =
    path === '/cards' ? await import('@/routes/_authed/cards.index') : await import('@/routes/_authed/cards.revisar');
  const queryClient = new QueryClient();
  const root = createRootRoute({ component: Outlet });
  const screenRoute = createRoute({ ...(Route.options as object), getParentRoute: () => root, path } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      screenRoute,
      ...['/', '/textos', path === '/cards' ? '/cards/revisar' : '/cards'].map((other) =>
        createRoute({ getParentRoute: () => root, path: other, component: () => <p>{other}</p> }),
      ),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient, user: { id: userId } },
  } as never);
  await router.load();
  return {
    router,
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

export const renderCards = (userId?: string) => renderRoute('/cards', userId);
