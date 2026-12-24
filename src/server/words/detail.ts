import { and, asc, count, countDistinct, desc, eq, inArray, isNotNull, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { isLanguage, type Language } from '@/domain/settings';
import type { WordStatus } from '@/domain/words/count';
import type { WordDetail, WordEvent, WordSentences } from '@/domain/words/detail';
import type { WordSource } from '@/domain/words/ops';
import {
  audioFile,
  card,
  sentence,
  textTable,
  textVariant,
  word,
  wordOccurrence,
  wordStatusChange,
} from '../db/schema';
import type { Executor } from '../texts/texts';

export const SENTENCES_PAGE = 5;

const base = alias(word, 'base');
const eventWord = alias(word, 'event_word');
const eventBase = alias(word, 'event_base');

// A palavra da conta e as que contam junto dela: ela e, se for base, as formas.
async function readUnit(db: Executor, userId: string, language: Language, term: string) {
  const [row] = await db
    .select({
      id: word.id,
      term: word.term,
      status: word.status,
      meaning: word.meaning,
      note: word.note,
      baseTerm: base.term,
    })
    .from(word)
    .leftJoin(base, eq(base.id, word.baseWordId))
    .where(and(eq(word.userId, userId), eq(word.language, language), eq(word.term, term)));
  if (!row) return null;
  const forms = await db
    .select({ id: word.id, term: word.term, status: word.status, meaning: word.meaning })
    .from(word)
    .where(and(eq(word.userId, userId), eq(word.baseWordId, row.id)))
    .orderBy(asc(word.createdAt), asc(word.term));
  return { row, forms, ids: [row.id, ...forms.map((form) => form.id)] };
}

export async function readWordDetail(
  db: Executor,
  userId: string,
  language: Language,
  term: string,
): Promise<WordDetail> {
  const unit = await readUnit(db, userId, language, term);
  if (unit === null) return { status: 'not-found' };
  const { row, forms, ids } = unit;
  const [totals] = await db
    .select({ texts: countDistinct(wordOccurrence.textId), sentences: countDistinct(wordOccurrence.sentenceId) })
    .from(wordOccurrence)
    .where(and(eq(wordOccurrence.userId, userId), inArray(wordOccurrence.wordId, ids)));
  // Os eventos da própria palavra e, numa base, os de quem entrou ou saiu dela.
  const history = await db
    .select({
      kind: wordStatusChange.kind,
      from: wordStatusChange.fromStatus,
      to: wordStatusChange.toStatus,
      baseTerm: eventBase.term,
      term: eventWord.term,
      source: wordStatusChange.source,
      at: wordStatusChange.changedAt,
    })
    .from(wordStatusChange)
    .innerJoin(eventWord, eq(eventWord.id, wordStatusChange.wordId))
    .leftJoin(eventBase, eq(eventBase.id, wordStatusChange.baseWordId))
    .where(
      and(
        eq(wordStatusChange.userId, userId),
        or(eq(wordStatusChange.wordId, row.id), eq(wordStatusChange.baseWordId, row.id)),
      ),
    )
    .orderBy(desc(wordStatusChange.changedAt), desc(wordStatusChange.receivedAt), asc(eventWord.term));
  return {
    status: 'found',
    word: {
      term: row.term,
      status: row.status as WordStatus,
      baseTerm: row.baseTerm,
      meaning: row.meaning,
      note: row.note,
    },
    forms: forms.map((form) => ({
      term: form.term,
      status: form.status as WordStatus,
      baseTerm: row.term,
      meaning: form.meaning,
    })),
    texts: totals?.texts ?? 0,
    sentences: totals?.sentences ?? 0,
    history: history.map((event) => ({
      kind: event.kind as WordEvent['kind'],
      from: event.from as WordStatus,
      to: event.to as WordStatus,
      baseTerm: event.baseTerm,
      term: event.term,
      source: event.source as WordSource,
      at: event.at.toISOString(),
    })),
  };
}

// As frases onde a palavra (ou o grupo) aparece, na ordem dos textos, 5 por página (D26). Frase com a palavra e uma
// forma dela vem uma vez.
export async function readWordSentences(
  db: Executor,
  userId: string,
  language: Language,
  term: string,
  page: number,
): Promise<WordSentences> {
  const unit = await readUnit(db, userId, language, term);
  if (unit === null) return { total: 0, items: [] };
  const where = and(eq(wordOccurrence.userId, userId), inArray(wordOccurrence.wordId, unit.ids));
  const [totals] = await db
    .select({ total: count(sentence.id) })
    .from(sentence)
    .where(inArray(sentence.id, db.select({ id: wordOccurrence.sentenceId }).from(wordOccurrence).where(where)));
  const rows = await db
    .select({
      sentenceId: sentence.id,
      textId: textTable.id,
      number: textTable.number,
      title: textTable.title,
      variantId: textVariant.id,
      original: sentence.original,
      translation: sentence.translation,
      translationLanguage: textTable.translationLanguage,
      startMs: sentence.startMs,
      endMs: sentence.endMs,
      // Só áudio pronto tem duração.
      audioMs: audioFile.durationMs,
    })
    .from(sentence)
    .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
    .innerJoin(textTable, and(eq(textTable.id, textVariant.textId), eq(textTable.userId, userId)))
    .leftJoin(
      audioFile,
      and(eq(audioFile.id, textVariant.audioFileId), eq(audioFile.userId, userId), isNotNull(audioFile.durationMs)),
    )
    .where(inArray(sentence.id, db.select({ id: wordOccurrence.sentenceId }).from(wordOccurrence).where(where)))
    .orderBy(asc(textTable.number), asc(textVariant.position), asc(sentence.position))
    .limit(SENTENCES_PAGE)
    .offset((page - 1) * SENTENCES_PAGE);
  const carded =
    rows.length === 0
      ? []
      : await db
          .selectDistinctOn([card.sentenceId], { sentenceId: card.sentenceId })
          .from(card)
          .where(
            and(
              eq(card.userId, userId),
              inArray(
                card.sentenceId,
                rows.map((item) => item.sentenceId),
              ),
            ),
          );
  const inCards = new Set(carded.map((item) => item.sentenceId));
  return {
    total: totals?.total ?? 0,
    items: rows.map(({ audioMs, translationLanguage, ...item }) => {
      if (!isLanguage(translationLanguage)) throw new Error('Idioma desconhecido em text');
      return { ...item, translationLanguage, hasAudio: audioMs !== null, inCards: inCards.has(item.sentenceId) };
    }),
  };
}
