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
import { buildReviewQueue, type DeckCard, type ReviewDeck } from '@/domain/review-queue';
import { NEW_CARD_STATE } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import type { QueuedReview } from '@/shared/review/review-queue';

// O dia do baralho dos testes (Recife).
const DAY = {
  day: '2026-12-23',
  startMs: Date.parse('2026-12-23T03:00:00.000Z'),
  endMs: Date.parse('2026-12-24T03:00:00.000Z'),
};

// A fila embaralha pelo dia e pelo card. Os IDs saem já na ordem dela, para a sessão seguir a ordem em que o teste criou os
// cards.
const orderedIds = buildReviewQueue(
  Array.from({ length: 200 }, () => ({
    ...NEW_CARD_STATE,
    cardId: newId(),
    sentenceId: newId(),
    textId: 't',
    kind: 'reading' as const,
    createdAt: '2026-12-01T12:00:00.000Z',
    sentencePosition: 0,
    archived: false,
    translation: 'x',
    hasAudio: false,
    startMs: null,
    endMs: null,
  })),
  [],
  DAY,
  { limits: { newPerDay: 200, reviewsPerDay: 200, newOrder: 'mixed' } },
).cards.map((card) => card.cardId);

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
    cardId: orderedIds.shift() ?? newId(),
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
    language: 'en',
    translationLanguage: 'pt-BR',
    ...overrides,
  };
}

export function reviewDeck(cards: DeckCard[] = [], overrides: Partial<ReviewDeck> = {}): ReviewDeck {
  return {
    status: 'ok',
    day: DAY.day,
    dayStartIso: new Date(DAY.startMs).toISOString(),
    dayEndIso: new Date(DAY.endMs).toISOString(),
    limits: { newPerDay: 20, reviewsPerDay: 200, newOrder: 'mixed' },
    texts: [],
    pool: cards,
    facts: [],
    totalCards: cards.length,
    next: null,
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

// Uma promessa que o teste solta quando quiser.
export function deferred<T = void>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// A tela montada pela rota de verdade (loader, esqueleto e falha). O teste precisa de `vi.mock('./cards.server')`.
const ROUTES = {
  '/cards': () => import('@/routes/_authed/cards.index'),
  '/cards/revisar': () => import('@/routes/_authed/cards.revisar'),
  '/cards/estudo-livre': () => import('@/routes/_authed/cards.estudo-livre'),
  '/cards/dificeis': () => import('@/routes/_authed/cards.dificeis'),
};

export async function renderRoute(
  path: keyof typeof ROUTES,
  userId = newId(),
  search = '',
  // Segura a ida ao Desvendar, como a leitura do texto na rede.
  desvendarLoader?: () => Promise<unknown>,
) {
  const { Route } = await ROUTES[path]();
  const queryClient = new QueryClient();
  const root = createRootRoute({ component: Outlet });
  const screenRoute = createRoute({ ...(Route.options as object), getParentRoute: () => root, path } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      screenRoute,
      ...['/', '/textos', '/ajustes', '/textos/$textId/desvendar', ...Object.keys(ROUTES)]
        .filter((other) => other !== path)
        .map((other) =>
          createRoute({
            getParentRoute: () => root,
            path: other,
            component: () => <p>{other}</p>,
            ...(other === '/textos/$textId/desvendar' && desvendarLoader && { loader: desvendarLoader }),
          }),
        ),
    ]),
    history: createMemoryHistory({ initialEntries: [`${path}${search}`] }),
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
