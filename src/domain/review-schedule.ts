// O agendamento FSRS de um card (spec 2.1b). Puro e usado dos dois lados: o cliente calcula a prévia dos botões e o
// servidor grava, com o mesmo instante e sem fuzz, então o intervalo mostrado é o gravado (C-02).
import { DefaultScheduler } from 'ts-fsrs';

// 1 De novo, 2 Difícil, 3 Bom, 4 Fácil.
export const REVIEW_RATINGS = [1, 2, 3, 4] as const;
export type ReviewRating = (typeof REVIEW_RATINGS)[number];

// 0 novo, 1 aprendendo, 2 revisão, 3 reaprendendo.
export type FsrsState = 0 | 1 | 2 | 3;

// Datas em ISO: o estado vai da server function ao navegador e à fila do aparelho como JSON.
export type CardState = {
  dueAt: string | null;
  lastReviewAt: string | null;
  stability: number;
  difficulty: number;
  state: FsrsState;
  learningStep: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
};

export type SchedulableCard = CardState & { cardId: string; createdAt: string };

export type ScheduledReview = {
  // O instante que vale, já com o piso: é o `reviewed_at` gravado.
  at: string;
  next: CardState;
};

export const NEW_CARD_STATE: CardState = {
  dueAt: null,
  lastReviewAt: null,
  stability: 0,
  difficulty: 0,
  state: 0,
  learningStep: 0,
  scheduledDays: 0,
  reps: 0,
  lapses: 0,
};

// O nome que a biblioteca pede junto do estado; reaprendendo também é `learning` para ela.
const SCHEDULE_STATUS = ['new', 'learning', 'review', 'learning'] as const;

const createScheduler = () => DefaultScheduler({ version: 'FSRS-6', enableFuzz: false });
let scheduler: ReturnType<typeof createScheduler> | undefined;

// A biblioteca carrega o modelo sob demanda: a tela chama isto antes, para responder sem rede.
export function loadScheduler(): ReturnType<typeof createScheduler> {
  scheduler ??= createScheduler().catch((error: unknown) => {
    scheduler = undefined;
    throw error;
  });
  return scheduler;
}

// Relógio do aparelho atrasado: a resposta não pode ser anterior ao card nem à última resposta (a biblioteca recusa).
export function effectiveReviewTime(
  reviewedAt: string,
  card: { createdAt: string; lastReviewAt: string | null },
): string {
  const floors = [reviewedAt, card.createdAt, card.lastReviewAt ?? card.createdAt];
  return new Date(Math.max(...floors.map((value) => Date.parse(value)))).toISOString();
}

export async function scheduleReview(
  card: SchedulableCard,
  rating: ReviewRating,
  reviewedAt: string,
): Promise<ScheduledReview> {
  const fsrs = await loadScheduler();
  const at = effectiveReviewTime(reviewedAt, card);
  const now = new Date(at);
  const { card: next } = fsrs.review({
    card: {
      cardId: card.cardId,
      scheduleStatus: SCHEDULE_STATUS[card.state],
      // Card novo não tem data: vale a da resposta, como num card recém-criado pela biblioteca.
      dueAt: card.dueAt === null ? now : new Date(card.dueAt),
      lastReviewAt: card.lastReviewAt === null ? null : new Date(card.lastReviewAt),
      stability: card.stability,
      difficulty: card.difficulty,
      state: card.state,
      learningStep: card.learningStep,
      scheduledDays: card.scheduledDays,
      reps: card.reps,
      lapses: card.lapses,
    },
    grade: rating,
    now,
  });
  return {
    at,
    next: {
      dueAt: next.dueAt.toISOString(),
      lastReviewAt: at,
      stability: next.stability,
      difficulty: next.difficulty,
      state: next.state,
      learningStep: next.learningStep,
      scheduledDays: next.scheduledDays,
      reps: next.reps,
      lapses: next.lapses,
    },
  };
}

// O que cada botão agendaria se respondido no instante dado.
export async function previewReview(
  card: SchedulableCard,
  reviewedAt: string,
): Promise<Record<ReviewRating, ScheduledReview>> {
  const [again, hard, good, easy] = await Promise.all([
    scheduleReview(card, 1, reviewedAt),
    scheduleReview(card, 2, reviewedAt),
    scheduleReview(card, 3, reviewedAt),
    scheduleReview(card, 4, reviewedAt),
  ]);
  return { 1: again, 2: hard, 3: good, 4: easy };
}

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

// "1min", "6min", "2d", como nos botões do protótipo.
export function formatInterval({ at, next }: ScheduledReview): string {
  const ms = next.dueAt === null ? 0 : Date.parse(next.dueAt) - Date.parse(at);
  return ms < DAY_MS ? `${Math.max(1, Math.round(ms / MINUTE_MS))}min` : `${Math.round(ms / DAY_MS)}d`;
}
