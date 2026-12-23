import { and, eq, gte, isNotNull, lt } from 'drizzle-orm';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import { findNextReview } from '@/domain/review-next';
import {
  buildReviewQueue,
  type DeckCard,
  type RecordReviewResult,
  type ReviewAnswer,
  type ReviewDeck,
  type ReviewFact,
} from '@/domain/review-queue';
import { type CardState, type FsrsState, scheduleReview } from '@/domain/review-schedule';
import type { Phase } from '@/domain/texts';
import { dayWindow } from '@/domain/today';
import { audioFile, card, cardReview, sentence, textTable, textVariant } from '../db/schema';
import { readSettings } from '../settings/settings';
import { lockUser } from '../texts/lock';
import type { Executor } from '../texts/texts';

const iso = (date: Date | null) => (date === null ? null : date.toISOString());

function stateOf(row: typeof card.$inferSelect): CardState {
  return {
    dueAt: iso(row.dueAt),
    lastReviewAt: iso(row.lastReviewAt),
    stability: row.stability,
    difficulty: row.difficulty,
    state: row.state as FsrsState,
    learningStep: row.learningStep,
    scheduledDays: row.scheduledDays,
    reps: row.reps,
    lapses: row.lapses,
  };
}

async function readCandidates(db: Executor, userId: string): Promise<DeckCard[]> {
  const rows = await db
    .select({
      card,
      sentence: {
        position: sentence.position,
        original: sentence.original,
        translation: sentence.translation,
        startMs: sentence.startMs,
        endMs: sentence.endMs,
      },
      variantId: textVariant.id,
      text: {
        id: textTable.id,
        number: textTable.number,
        title: textTable.title,
        phase: textTable.phase,
        archivedAt: textTable.archivedAt,
      },
      audioStatus: audioFile.status,
    })
    .from(card)
    .innerJoin(sentence, eq(sentence.id, card.sentenceId))
    .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
    .innerJoin(textTable, and(eq(textTable.id, textVariant.textId), eq(textTable.userId, userId)))
    .leftJoin(audioFile, and(eq(audioFile.id, textVariant.audioFileId), eq(audioFile.userId, userId)))
    .where(eq(card.userId, userId));
  return rows.map((row) => ({
    ...stateOf(row.card),
    cardId: row.card.id,
    sentenceId: row.card.sentenceId,
    kind: row.card.kind as DeckCard['kind'],
    createdAt: row.card.createdAt.toISOString(),
    sentencePosition: row.sentence.position,
    original: row.sentence.original,
    translation: row.sentence.translation,
    startMs: row.sentence.startMs,
    endMs: row.sentence.endMs,
    hasAudio: row.audioStatus === 'ready',
    variantId: row.variantId,
    textId: row.text.id,
    textNumber: row.text.number,
    textTitle: row.text.title,
    phase: row.text.phase as Phase,
    archived: row.text.archivedAt !== null,
  }));
}

// A fila de hoje no fuso de Ajustes (spec 2.1b, D1 a D6). Em série: no teste a conexão é uma só.
export async function readReviewDeck(db: Executor, userId: string, now: Date = new Date()): Promise<ReviewDeck> {
  const { timezone } = await readSettings(db, userId);
  const window = dayWindow(now.getTime(), timezone);
  const candidates = await readCandidates(db, userId);
  const rows = await db
    .select({
      id: cardReview.id,
      cardId: cardReview.cardId,
      sentenceId: card.sentenceId,
      round: cardReview.round,
      reviewedAt: cardReview.reviewedAt,
    })
    .from(cardReview)
    .leftJoin(card, eq(card.id, cardReview.cardId))
    .where(
      and(
        eq(cardReview.userId, userId),
        isNotNull(cardReview.round),
        gte(cardReview.reviewedAt, new Date(window.startMs)),
        lt(cardReview.reviewedAt, new Date(window.endMs)),
      ),
    );
  const facts: ReviewFact[] = rows.map((row) => ({
    ...row,
    round: row.round ?? 0,
    reviewedAt: row.reviewedAt.toISOString(),
  }));
  return {
    status: 'ok',
    day: window.day,
    dayStartIso: new Date(window.startMs).toISOString(),
    dayEndIso: new Date(window.endMs).toISOString(),
    totalCards: candidates.length,
    next: findNextReview(candidates, window, timezone),
    ...buildReviewQueue(candidates, facts, window),
  };
}

// Uma resposta (design 2.1b §2). Sob a trava do usuário, a mesma do apagar e do tirar card: a rodada lida é a gravada.
export async function recordReview(
  db: Executor,
  userId: string,
  input: ReviewAnswer,
  now: Date = new Date(),
): Promise<RecordReviewResult> {
  if (input.userId !== userId) return { status: 'wrong_account' };
  if (Date.parse(input.reviewedAt) > now.getTime() + LISTEN_FUTURE_TOLERANCE_MS) return { status: 'rejected' };
  return await db.transaction(async (tx): Promise<RecordReviewResult> => {
    await lockUser(tx, userId);
    const [known] = await tx
      .select({ id: cardReview.id })
      .from(cardReview)
      .where(and(eq(cardReview.id, input.id), eq(cardReview.userId, userId)));
    if (known) return { status: 'recorded' };
    const [found] = await tx
      .select({ card, textId: textVariant.textId })
      .from(card)
      .innerJoin(sentence, eq(sentence.id, card.sentenceId))
      .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
      .where(and(eq(card.id, input.cardId), eq(card.userId, userId)));
    const answer = { id: input.id, userId, rating: input.rating, round: input.round };
    if (!found) {
      // O card saiu depois de respondido: a resposta fica no texto, se ele ainda é do usuário.
      const [owned] = await tx
        .select({ id: textTable.id })
        .from(textTable)
        .where(and(eq(textTable.id, input.textId), eq(textTable.userId, userId)));
      if (owned) {
        const kept = await tx
          .insert(cardReview)
          .values({
            ...answer,
            cardId: null,
            textId: owned.id,
            kind: input.kind,
            reviewedAt: new Date(input.reviewedAt),
          })
          .onConflictDoNothing()
          .returning({ id: cardReview.id });
        // O ID já é de outra conta: não foi gravada, e não adianta reenviar.
        if (kept.length === 0) return { status: 'discarded' };
      }
      return { status: 'recorded' };
    }
    const current = found.card;
    // D9: outra resposta desta rodada chegou antes; ou a anterior desta corrente perdeu, e a tela mostrou outro estado.
    if (input.round < current.reps) return { status: 'discarded' };
    if (input.round > current.reps) return { status: 'ahead' };
    const previous = input.previousReviewAt === null ? null : Date.parse(input.previousReviewAt);
    if (previous !== (current.lastReviewAt?.getTime() ?? null)) return { status: 'discarded' };

    const { at, next } = await scheduleReview(
      { ...stateOf(current), cardId: current.id, createdAt: current.createdAt.toISOString() },
      input.rating,
      input.reviewedAt,
    );
    const inserted = await tx
      .insert(cardReview)
      .values({ ...answer, cardId: current.id, textId: found.textId, kind: current.kind, reviewedAt: new Date(at) })
      .onConflictDoNothing()
      .returning({ id: cardReview.id });
    // Sem inserir, o ID é de outra conta (o desta já foi visto acima).
    if (inserted.length === 0) return { status: 'discarded' };
    await tx
      .update(card)
      .set({ ...next, dueAt: next.dueAt === null ? null : new Date(next.dueAt), lastReviewAt: new Date(at) })
      .where(eq(card.id, current.id));
    return { status: 'recorded' };
  });
}
