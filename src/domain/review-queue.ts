// A fila de revisão do dia (spec 2.1b, D1 a D6). Pura e sem `ts-fsrs`: o servidor monta, a tela desconta o que ainda está
// na fila do aparelho. Sem relógio: quem chama passa a janela do dia no fuso (`dayWindow`).
import { type CardContent, type CardKind, isCardReady } from './cards';
import type { CardState, FsrsState, ReviewRating } from './review-schedule';
import type { Phase } from './texts';
import type { DayWindow } from './today';

export const NEW_CARDS_PER_DAY = 20;
export const REVIEWS_PER_DAY = 200;

export type QueueCandidate = CardContent & {
  cardId: string;
  sentenceId: string;
  textId: string;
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

// `left*`: o que o limite cortou no escopo e "fica para amanhã". O irmão que espera (D3) não conta.
export type ScopedQueue<T> = ReviewQueue<T> & { leftNew: number; leftReviews: number };

export type NewCardOrder = 'mixed' | 'last';
export type ReviewLimits = { newPerDay: number; reviewsPerDay: number; newOrder: NewCardOrder };

const DEFAULT_LIMITS: ReviewLimits = {
  newPerDay: NEW_CARDS_PER_DAY,
  reviewsPerDay: REVIEWS_PER_DAY,
  newOrder: 'mixed',
};

export type QueueOptions = {
  limits?: ReviewLimits;
  // Os textos do escopo; sem eles, todos.
  textIds?: readonly string[] | null;
};

// Passo curto de aprendizado: o card volta na mesma sessão (D4).
export const isLearningState = (state: FsrsState) => state === 1 || state === 3;

const within = (iso: string, window: DayWindow) => {
  const at = Date.parse(iso);
  return at >= window.startMs && at < window.endMs;
};

export const dueMs = (card: { dueAt: string | null }) => (card.dueAt === null ? 0 : Date.parse(card.dueAt));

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

// D5: numa ordem que não muda ao recarregar nem quando um deles sai.
function shuffled<T extends QueueCandidate>(cards: readonly T[], day: string): T[] {
  return cards
    .map((card) => ({ card, key: hash(`${day}:${card.cardId}`) }))
    .sort((a, b) => a.key - b.key || a.card.cardId.localeCompare(b.card.cardId))
    .map((item) => item.card);
}

// O limite é um só, do dia inteiro: conta o respondido em qualquer escopo.
function budget(facts: readonly ReviewFact[], limits: ReviewLimits): { newCards: number; reviews: number } {
  const used = usedToday(facts);
  return {
    newCards: Math.max(0, limits.newPerDay - used.newCards),
    reviews: Math.max(0, limits.reviewsPerDay - used.reviews),
  };
}

// O corte vem depois do escopo: a contagem de um texto ou tag é o que aquele escopo mostraria, e a soma deles pode passar
// do total.
export function buildReviewQueue<T extends QueueCandidate>(
  candidates: readonly T[],
  reviews: readonly ReviewFact[],
  window: DayWindow,
  { limits = DEFAULT_LIMITS, textIds = null }: QueueOptions = {},
): ScopedQueue<T> {
  const today = reviews.filter((fact) => within(fact.reviewedAt, window));
  const answered = new Set(today.map((fact) => fact.cardId));
  const scope = textIds === null ? null : new Set(textIds);
  const eligible = oneKindPerSentence(
    candidates.filter((card) => isEligible(card, window)),
    today,
  ).filter((card) => scope === null || scope.has(card.textId));
  const left = budget(today, limits);

  // Já respondidos hoje voltam ao fim, na ordem da última resposta.
  const again = eligible
    .filter((card) => answered.has(card.cardId))
    .sort((a, b) => Date.parse(a.lastReviewAt ?? a.createdAt) - Date.parse(b.lastReviewAt ?? b.createdAt));
  const waiting = eligible.filter((card) => !answered.has(card.cardId));
  const steps = waiting.filter((card) => card.reps > 0 && isLearningState(card.state));
  const due = waiting
    .filter((card) => card.reps > 0 && !isLearningState(card.state))
    .sort((a, b) => dueMs(a) - dueMs(b) || a.cardId.localeCompare(b.cardId));
  const fresh = waiting.filter((card) => card.reps === 0).sort(newOrder);
  const takenDue = due.slice(0, left.reviews);
  const takenFresh = fresh.slice(0, left.newCards);

  const first =
    limits.newOrder === 'last'
      ? [...shuffled([...steps, ...takenDue], window.day), ...shuffled(takenFresh, window.day)]
      : shuffled([...steps, ...takenDue, ...takenFresh], window.day);

  return {
    ...count([...first, ...again]),
    // Com o limite de novos em zero eles não "ficam para amanhã".
    leftNew: limits.newPerDay === 0 ? 0 : fresh.length - takenFresh.length,
    leftReviews: due.length - takenDue.length,
  };
}

// A barra "hoje" dos próximos 7 dias: todo card agendado que vence até o fim do dia, sem o limite (D15).
export function scheduledToday(candidates: readonly QueueCandidate[], window: DayWindow): number {
  return candidates.filter((card) => card.reps > 0 && isEligible(card, window)).length;
}

function count<T extends { reps: number }>(cards: T[]): ReviewQueue<T> {
  const newCount = cards.filter((card) => card.reps === 0).length;
  return { cards, newCount, reviewCount: cards.length - newCount };
}

export type NextReview = { inDays: number; count: number };

// Uma resposta que o servidor ainda pode não ter.
export type PendingReview = {
  cardId: string;
  sentenceId: string;
  round: number;
  reviewedAt: string;
  next: CardState;
};

// Uma resposta do aparelho com o ID que o servidor vai gravar.
export type PendingFact = PendingReview & { id: string };

// O que o aparelho já respondeu entra na leitura do servidor antes da conta: vira resposta do dia (gasta o limite e segura
// o irmão, em qualquer escopo) e leva o card ao estado novo. A mesma resposta, já gravada ou repetida, conta uma vez.
export function withPending<T extends QueueCandidate>(
  pool: readonly T[],
  facts: readonly ReviewFact[],
  pending: readonly PendingFact[],
): { pool: T[]; facts: ReviewFact[] } {
  const known = new Map(facts.map((fact) => [fact.id, fact]));
  const latest = new Map<string, PendingFact>();
  for (const item of pending) {
    if (item.round >= (latest.get(item.cardId)?.round ?? 0)) latest.set(item.cardId, item);
    const { id, cardId, sentenceId, round, reviewedAt } = item;
    if (!known.has(id)) known.set(id, { id, cardId, sentenceId, round, reviewedAt });
  }
  return {
    pool: pool.map((card) => {
      const item = latest.get(card.cardId);
      // `round` atrás de `reps`: o servidor já tem esta resposta.
      return item === undefined || item.round < card.reps ? card : { ...card, ...item.next };
    }),
    facts: [...known.values()],
  };
}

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

// `recorded`: gravada ou repetida. `discarded`: a corrente perdeu (outra resposta da rodada chegou antes); o aparelho solta
// esta e as que nasceram dela. `ahead`: falta a resposta anterior. `rejected`: o horário do aparelho está adiantado.
// `wrong_account`: é de outra conta.
export type RecordReviewResult = { status: 'recorded' | 'discarded' | 'ahead' | 'rejected' | 'wrong_account' };
