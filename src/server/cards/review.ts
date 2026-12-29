import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, or, type SQL, sql } from 'drizzle-orm';
import { isCardReady } from '@/domain/cards';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import { findNextReview } from '@/domain/review-next';
import {
  countReviewQueue,
  type DeckCard,
  type DeckText,
  isEligible,
  type QueueCandidate,
  type RecordReviewResult,
  type ReviewAnswer,
  type ReviewDeck,
  type ReviewFact,
  type ReviewLimits,
} from '@/domain/review-queue';
import { type CardState, type FsrsState, scheduleReview } from '@/domain/review-schedule';
import type { Settings } from '@/domain/settings';
import type { Phase } from '@/domain/texts';
import { type DayWindow, dayWindow } from '@/domain/today';
import {
  audioFile,
  card,
  cardReview,
  cardReviewCounted,
  sentence,
  tag,
  textTable,
  textTag,
  textVariant,
} from '../db/schema';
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

// Tipo desligado em Ajustes fica fora da revisão, do estudo livre e dos números (spec 2.1c, D8).
export const isKindEnabled = (
  item: Pick<DeckCard, 'kind'>,
  settings: Pick<Settings, 'listeningCards' | 'readingCards'>,
) => (item.kind === 'listening' ? settings.listeningCards : settings.readingCards);

// As condições das junções do card ao texto e ao áudio, sempre do próprio usuário.
const ownText = (userId: string) => and(eq(textTable.id, textVariant.textId), eq(textTable.userId, userId));
const ownAudio = (userId: string) => and(eq(audioFile.id, textVariant.audioFileId), eq(audioFile.userId, userId));

// `cardIds` lê só esses cards; sem ela, o baralho inteiro.
export async function readCandidates(
  db: Executor,
  userId: string,
  { cardIds }: { cardIds?: readonly string[] } = {},
): Promise<DeckCard[]> {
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
        language: textTable.language,
        translationLanguage: textTable.translationLanguage,
      },
      audioStatus: audioFile.status,
    })
    .from(card)
    .innerJoin(sentence, eq(sentence.id, card.sentenceId))
    .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
    .innerJoin(textTable, ownText(userId))
    .leftJoin(audioFile, ownAudio(userId))
    .where(and(eq(card.userId, userId), cardIds ? inArray(card.id, [...cardIds]) : undefined));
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
    language: row.text.language,
    translationLanguage: row.text.translationLanguage,
    archived: row.text.archivedAt !== null,
  }));
}

// Os textos que o escopo pode escolher: os não arquivados com card de tipo ligado.
async function readDeckTexts(db: Executor, userId: string, cards: readonly DeckCard[]): Promise<DeckText[]> {
  const texts = new Map<string, DeckText>();
  for (const item of cards) {
    if (item.archived) continue;
    const text = texts.get(item.textId) ?? {
      textId: item.textId,
      number: item.textNumber,
      title: item.textTitle,
      phase: item.phase,
      tags: [],
      free: 0,
    };
    if (isCardReady(item.kind, item)) text.free += 1;
    texts.set(item.textId, text);
  }
  if (texts.size === 0) return [];
  const rows = await db
    .select({ textId: textTag.textId, name: tag.name })
    .from(textTag)
    .innerJoin(tag, and(eq(tag.id, textTag.tagId), eq(tag.userId, userId)))
    .where(inArray(textTag.textId, [...texts.keys()]))
    .orderBy(asc(textTag.position));
  for (const row of rows) texts.get(row.textId)?.tags.push(row.name);
  return [...texts.values()].sort((a, b) => a.number - b.number);
}

const limitsOf = (settings: Settings): ReviewLimits => ({
  newPerDay: settings.newCardsPerDay,
  reviewsPerDay: settings.reviewsPerDay,
  newOrder: settings.newCardOrder,
});

// As respostas da revisão dadas no dia: o que gasta o limite e segura o irmão.
async function readDayFacts(db: Executor, userId: string, window: DayWindow): Promise<ReviewFact[]> {
  const rows = await db
    .select({
      id: cardReviewCounted.id,
      cardId: cardReviewCounted.cardId,
      sentenceId: card.sentenceId,
      round: cardReviewCounted.round,
      reviewedAt: cardReviewCounted.reviewedAt,
    })
    .from(cardReviewCounted)
    .leftJoin(card, eq(card.id, cardReviewCounted.cardId))
    .where(
      and(
        eq(cardReviewCounted.userId, userId),
        isNotNull(cardReviewCounted.round),
        gte(cardReviewCounted.reviewedAt, new Date(window.startMs)),
        lt(cardReviewCounted.reviewedAt, new Date(window.endMs)),
      ),
    );
  return rows.map((row) => ({ ...row, round: row.round ?? 0, reviewedAt: row.reviewedAt.toISOString() }));
}

// As colunas que a regra da fila usa. O `satisfies` cobra uma por campo de `QueueCandidate`: o `db.execute` só declara o
// tipo da linha, não o confere. `to_json` escreve o horário em ISO.
const CANDIDATE_COLUMNS = {
  cardId: sql`${card.id}`,
  sentenceId: sql`${card.sentenceId}`,
  kind: sql`${card.kind}`,
  createdAt: sql`to_json(${card.createdAt}) #>> '{}'`,
  dueAt: sql`to_json(${card.dueAt}) #>> '{}'`,
  lastReviewAt: sql`to_json(${card.lastReviewAt}) #>> '{}'`,
  state: sql`${card.state}`,
  reps: sql`${card.reps}`,
  sentencePosition: sql`${sentence.position}`,
  translation: sql`${sentence.translation}`,
  startMs: sql`${sentence.startMs}`,
  endMs: sql`${sentence.endMs}`,
  textId: sql`${textVariant.textId}`,
  hasAudio: sql`${audioFile.status} is not distinct from 'ready'`,
  archived: sql`false`,
} satisfies Record<keyof QueueCandidate, SQL>;

// Sem o arquivado nem o que vence depois de hoje, que `isEligible` já excluiria. Sem o mapeamento de linhas do Drizzle,
// que sozinho levava um quarto do teto da tela (C-07).
export async function readTodayCandidates(db: Executor, userId: string, dayEndMs: number): Promise<QueueCandidate[]> {
  const columns = Object.entries(CANDIDATE_COLUMNS).map(([name, value]) => sql`${value} as ${sql.identifier(name)}`);
  const dueToday = and(isNull(textTable.archivedAt), or(eq(card.reps, 0), lt(card.dueAt, new Date(dayEndMs))));
  const { rows } = await db.execute<QueueCandidate>(sql`
    select ${sql.join(columns, sql`, `)}
    from ${card}
    inner join ${sentence} on ${eq(sentence.id, card.sentenceId)}
    inner join ${textVariant} on ${eq(textVariant.id, sentence.variantId)}
    inner join ${textTable} on ${ownText(userId)}
    left join ${audioFile} on ${ownAudio(userId)}
    where ${and(eq(card.userId, userId), dueToday)}
  `);
  return rows;
}

// Os dois números da Hoje (spec 4.1, D1): a fila de "Todos" da aba Cards, sem mandar o baralho. Só as colunas que a
// regra usa: com 16.000 cards, ler tudo custaria o teto da tela (C-07).
export async function countTodayCards(
  db: Executor,
  userId: string,
  settings: Settings,
  now: Date,
): Promise<{ newCount: number; reviewCount: number }> {
  const window = dayWindow(now.getTime(), settings.timezone);
  const candidates = await readTodayCandidates(db, userId, window.endMs);
  const enabled = candidates.filter((item) => isKindEnabled(item, settings));
  const facts = await readDayFacts(db, userId, window);
  return countReviewQueue(enabled, facts, window, { limits: limitsOf(settings) });
}

// O que pode entrar hoje no fuso de Ajustes, com os limites e os tipos do usuário (spec 2.1c, D8 e D10). O corte pelos
// limites e pelo escopo é da tela. Em série: no teste a conexão é uma só.
export async function readReviewDeck(db: Executor, userId: string, now: Date = new Date()): Promise<ReviewDeck> {
  const settings = await readSettings(db, userId);
  const window = dayWindow(now.getTime(), settings.timezone);
  const limits = limitsOf(settings);
  const all = await readCandidates(db, userId);
  const enabled = all.filter((item) => isKindEnabled(item, settings));
  const facts = await readDayFacts(db, userId, window);
  return {
    status: 'ok',
    day: window.day,
    dayStartIso: new Date(window.startMs).toISOString(),
    dayEndIso: new Date(window.endMs).toISOString(),
    limits,
    texts: await readDeckTexts(db, userId, enabled),
    pool: enabled.filter((item) => isEligible(item, window)),
    facts,
    totalCards: all.length,
    next: findNextReview(enabled, window, settings.timezone, limits),
  };
}

type Received = Pick<ReviewAnswer, 'id' | 'userId' | 'cardId' | 'textId' | 'kind' | 'reviewedAt'> & {
  rating: ReviewAnswer['rating'];
  // Vazio no estudo livre.
  round: number | null;
};
type FoundCard = { card: typeof card.$inferSelect; textId: string };
type Refused = { status: 'recorded' | 'discarded' | 'rejected' | 'wrong_account' };

// O que vale para toda resposta, da revisão e do estudo livre: conta, horário, ID repetido e card que saiu. Sob a trava
// do usuário, a mesma do apagar e do tirar card; `apply` grava a resposta de um card que existe.
export async function receiveAnswer<R>(
  db: Executor,
  userId: string,
  input: Received,
  now: Date,
  apply: (tx: Executor, found: FoundCard) => Promise<R>,
): Promise<R | Refused> {
  if (input.userId !== userId) return { status: 'wrong_account' };
  if (Date.parse(input.reviewedAt) > now.getTime() + LISTEN_FUTURE_TOLERANCE_MS) return { status: 'rejected' };
  return await db.transaction(async (tx): Promise<R | Refused> => {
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
    if (found) return await apply(tx, found);
    // O card saiu depois de respondido: a resposta fica no texto, se ele ainda é do usuário.
    const [owned] = await tx
      .select({ id: textTable.id })
      .from(textTable)
      .where(and(eq(textTable.id, input.textId), eq(textTable.userId, userId)));
    if (!owned) return { status: 'recorded' };
    const kept = await tx
      .insert(cardReview)
      .values({
        id: input.id,
        userId,
        cardId: null,
        textId: owned.id,
        kind: input.kind,
        rating: input.rating,
        round: input.round,
        reviewedAt: new Date(input.reviewedAt),
      })
      .onConflictDoNothing()
      .returning({ id: cardReview.id });
    // O ID já é de outra conta: não foi gravada, e não adianta reenviar.
    return { status: kept.length === 0 ? 'discarded' : 'recorded' };
  });
}

// Uma resposta da revisão (design 2.1b §2): a rodada lida sob a trava é a gravada.
export async function recordReview(
  db: Executor,
  userId: string,
  input: ReviewAnswer,
  now: Date = new Date(),
): Promise<RecordReviewResult> {
  return await receiveAnswer<RecordReviewResult>(db, userId, input, now, async (tx, found) => {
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
      .values({
        id: input.id,
        userId,
        rating: input.rating,
        round: input.round,
        cardId: current.id,
        textId: found.textId,
        kind: current.kind,
        reviewedAt: new Date(at),
        previousState: stateOf(current),
      })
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
