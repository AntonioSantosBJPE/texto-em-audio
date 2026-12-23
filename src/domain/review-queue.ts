// A fila de revisão do dia (spec 2.1b, D1 a D6). Pura e sem `ts-fsrs`: o servidor monta, a tela desconta o que ainda está
// na fila do aparelho. Sem relógio: quem chama passa a janela do dia no fuso (`dayWindow`).
import { type CardContent, type CardKind, isCardReady } from './cards';
import type { CardState, FsrsState, ReviewRating } from './review-schedule';
import type { Phase } from './texts';
import type { Timezone } from './timezones';
import { type DayWindow, dayWindow } from './today';

export const NEW_CARDS_PER_DAY = 20;
export const REVIEWS_PER_DAY = 200;

export type QueueCandidate = CardContent & {
  cardId: string;
  sentenceId: string;
  kind: CardKind;
  createdAt: string;
  sentencePosition: number;
  archived: boolean;
  state: FsrsState;
  reps: number;
  dueAt: string | null;
  lastReviewAt: string | null;
};

// Uma resposta gravada. `cardId` e `sentenceId` ficam vazios quando o card saiu depois.
export type ReviewFact = {
  id: string;
  cardId: string | null;
  sentenceId: string | null;
  round: number;
  reviewedAt: string;
};

export type ReviewQueue<T> = { cards: T[]; newCount: number; reviewCount: number };

// Passo curto de aprendizado: o card volta na mesma sessão (D4).
export const isLearningState = (state: FsrsState) => state === 1 || state === 3;

const within = (iso: string, window: DayWindow) => {
  const at = Date.parse(iso);
  return at >= window.startMs && at < window.endMs;
};

const dueMs = (card: { dueAt: string | null }) => (card.dueAt === null ? 0 : Date.parse(card.dueAt));

const listeningFirst = (kind: CardKind) => (kind === 'listening' ? 0 : 1);

const isEligible = (card: QueueCandidate, window: DayWindow) =>
  !card.archived && isCardReady(card.kind, card) && (card.reps === 0 || dueMs(card) < window.endMs);

// Entre Escuta e Leitura da mesma frase, qual entra hoje: passo em andamento, revisão mais vencida, novo (Escuta antes).
const rank = (card: QueueCandidate) => (card.reps === 0 ? 2 : isLearningState(card.state) ? 0 : 1);
const siblingOrder = (a: QueueCandidate, b: QueueCandidate) =>
  rank(a) - rank(b) || dueMs(a) - dueMs(b) || listeningFirst(a.kind) - listeningFirst(b.kind);

const newOrder = (a: QueueCandidate, b: QueueCandidate) =>
  Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
  a.sentencePosition - b.sentencePosition ||
  listeningFirst(a.kind) - listeningFirst(b.kind) ||
  a.cardId.localeCompare(b.cardId);

// D3: frase com resposta no dia só aceita o mesmo card; sem resposta, um dos dois.
function oneKindPerSentence<T extends QueueCandidate>(cards: readonly T[], facts: readonly ReviewFact[]): T[] {
  const answeredCards = new Set(facts.map((fact) => fact.cardId));
  const answeredSentences = new Set(facts.map((fact) => fact.sentenceId));
  const chosen = new Map<string, T>();
  const same: T[] = [];
  for (const card of cards) {
    if (answeredSentences.has(card.sentenceId)) {
      if (answeredCards.has(card.cardId)) same.push(card);
      continue;
    }
    const other = chosen.get(card.sentenceId);
    if (other === undefined || siblingOrder(card, other) < 0) chosen.set(card.sentenceId, card);
  }
  return [...same, ...chosen.values()];
}

// D1: "De novo" e os passos do mesmo card não gastam o limite outra vez.
function usedToday(facts: readonly ReviewFact[]): { newCards: number; reviews: number } {
  const started = new Set(facts.filter((fact) => fact.round === 0).map((fact) => fact.cardId ?? fact.id));
  const reviewed = new Set(facts.map((fact) => fact.cardId ?? fact.id).filter((key) => !started.has(key)));
  return { newCards: started.size, reviews: reviewed.size };
}

// FNV-1a com o embaralhamento final do MurmurHash3: a ordem só depende do dia e do card. Sem o final, IDs que diferem só
// no último caractere ficam vizinhos e os cards saem em blocos.
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) value = Math.imul(value ^ text.charCodeAt(at), 0x01000193);
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return (value ^ (value >>> 16)) >>> 0;
}

export function buildReviewQueue<T extends QueueCandidate>(
  candidates: readonly T[],
  reviews: readonly ReviewFact[],
  window: DayWindow,
): ReviewQueue<T> {
  const today = reviews.filter((fact) => within(fact.reviewedAt, window));
  const answered = new Set(today.map((fact) => fact.cardId));
  const eligible = oneKindPerSentence(
    candidates.filter((card) => isEligible(card, window)),
    today,
  );
  const used = usedToday(today);

  // Já respondidos hoje voltam ao fim, na ordem da última resposta.
  const again = eligible
    .filter((card) => answered.has(card.cardId))
    .sort((a, b) => Date.parse(a.lastReviewAt ?? a.createdAt) - Date.parse(b.lastReviewAt ?? b.createdAt));
  const waiting = eligible.filter((card) => !answered.has(card.cardId));
  const steps = waiting.filter((card) => card.reps > 0 && isLearningState(card.state));
  const due = waiting
    .filter((card) => card.reps > 0 && !isLearningState(card.state))
    .sort((a, b) => dueMs(a) - dueMs(b) || a.cardId.localeCompare(b.cardId))
    .slice(0, Math.max(0, REVIEWS_PER_DAY - used.reviews));
  const fresh = waiting
    .filter((card) => card.reps === 0)
    .sort(newOrder)
    .slice(0, Math.max(0, NEW_CARDS_PER_DAY - used.newCards));

  // D5: misturados, numa ordem que não muda ao recarregar nem quando um deles sai.
  const mixed = [...steps, ...due, ...fresh]
    .map((card) => ({ card, key: hash(`${window.day}:${card.cardId}`) }))
    .sort((a, b) => a.key - b.key || a.card.cardId.localeCompare(b.card.cardId))
    .map((item) => item.card);

  return count([...mixed, ...again]);
}

function count<T extends { reps: number }>(cards: T[]): ReviewQueue<T> {
  const newCount = cards.filter((card) => card.reps === 0).length;
  return { cards, newCount, reviewCount: cards.length - newCount };
}

export type NextReview = { inDays: number; count: number };

const DAY_MS = 86_400_000;

// Quando há o que rever de novo, a partir de amanhã; `null` se nada está marcado.
export function findNextReview(
  candidates: readonly QueueCandidate[],
  window: DayWindow,
  timezone: Timezone,
): NextReview | null {
  const tomorrow = dayWindow(window.endMs, timezone);
  const queueTomorrow = buildReviewQueue(candidates, [], tomorrow);
  if (queueTomorrow.cards.length > 0) return { inDays: 1, count: queueTomorrow.cards.length };
  const later = candidates
    .filter((card) => !card.archived && isCardReady(card.kind, card) && card.reps > 0 && dueMs(card) >= tomorrow.endMs)
    .map(dueMs);
  if (later.length === 0) return null;
  const day = dayWindow(Math.min(...later), timezone);
  return {
    inDays: Math.round((Date.parse(day.day) - Date.parse(window.day)) / DAY_MS),
    count: buildReviewQueue(candidates, [], day).cards.length,
  };
}

// Uma resposta que o servidor ainda pode não ter.
export type PendingReview = {
  cardId: string;
  sentenceId: string;
  round: number;
  reviewedAt: string;
  next: CardState;
};

// Tira do baralho lido o que já foi respondido neste aparelho: o card sai, ou vai ao fim com o estado novo se ainda é de
// hoje; o outro tipo da mesma frase espera (D3). Os limites se acertam sozinhos, porque o respondido estava no baralho.
export function applyPending<T extends QueueCandidate>(
  queue: ReviewQueue<T>,
  pending: readonly PendingReview[],
  window: DayWindow,
): ReviewQueue<T> {
  const latest = new Map<string, PendingReview>();
  for (const item of pending) {
    if (item.round >= (latest.get(item.cardId)?.round ?? 0)) latest.set(item.cardId, item);
  }
  const answeredToday = pending.filter((item) => within(item.reviewedAt, window));
  const answeredCards = new Set(answeredToday.map((item) => item.cardId));
  const answeredSentences = new Set(answeredToday.map((item) => item.sentenceId));

  const kept: T[] = [];
  const back: T[] = [];
  for (const card of queue.cards) {
    const item = latest.get(card.cardId);
    // Resposta que o servidor já tem (`round` atrás de `reps`) não muda nada.
    if (item === undefined || item.round < card.reps) {
      if (answeredSentences.has(card.sentenceId) && !answeredCards.has(card.cardId)) continue;
      kept.push(card);
    } else if (isLearningState(item.next.state) || dueMs(item.next) < window.endMs) {
      back.push({ ...card, ...item.next });
    }
  }
  back.sort((a, b) => Date.parse(a.lastReviewAt ?? a.createdAt) - Date.parse(b.lastReviewAt ?? b.createdAt));
  return count([...kept, ...back]);
}

// O card como a tela o mostra: o candidato, o agendamento inteiro e o que ele traz da frase e do texto.
export type DeckCard = QueueCandidate &
  CardState & {
    textId: string;
    textNumber: number;
    textTitle: string;
    phase: Phase;
    variantId: string;
    original: string;
  };

export type ReviewDeck = ReviewQueue<DeckCard> & {
  status: 'ok';
  // A janela do dia no fuso do usuário: `applyPending` a usa no aparelho.
  day: string;
  dayStartIso: string;
  dayEndIso: string;
  totalCards: number;
  next: NextReview | null;
};

// Uma resposta como sai do aparelho. `userId` é a conta dona da fila; `round` e `previousReviewAt` são o `reps` e o
// `lastReviewAt` do card quando foi mostrado.
export type ReviewAnswer = {
  id: string;
  userId: string;
  cardId: string;
  textId: string;
  kind: CardKind;
  rating: ReviewRating;
  round: number;
  reviewedAt: string;
  previousReviewAt: string | null;
};

// `recorded`: gravada, repetida ou descartada de propósito; a fila pode soltá-la. `rejected`: o horário do aparelho está
// adiantado, ou falta a resposta anterior; a fila guarda e tenta de novo. `wrong_account`: é de outra conta.
export type RecordReviewResult = { status: 'recorded' } | { status: 'rejected' } | { status: 'wrong_account' };
