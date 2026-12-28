import { and, asc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { isLanguage } from '@/domain/settings';
import { sentenceKey } from '@/domain/words/count';
import { extractWords } from '@/domain/words/extract';
import { suggestBase, suggestIgnore, type WordOccurrence } from '@/domain/words/suggest';
import type { TriageItem, TriageResult } from '@/domain/words/triage';
import { audioFile, card, sentence, textTable, textVariant, word } from '../db/schema';
import type { Executor } from '../texts/texts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// O que a triagem mostra (D13): um item por unidade do texto, na ordem da primeira aparição, qualquer que seja o status.
// Quem decide o que ainda falta é a tela, com as escolhas pendentes por cima.
export async function readTriage(db: Executor, userId: string, textId: string): Promise<TriageResult> {
  if (!UUID.test(textId)) return { status: 'not-found' };
  const [text] = await db
    .select({
      number: textTable.number,
      title: textTable.title,
      language: textTable.language,
      translationLanguage: textTable.translationLanguage,
    })
    .from(textTable)
    .where(and(eq(textTable.id, textId), eq(textTable.userId, userId)));
  if (!text) return { status: 'not-found' };
  const { language, translationLanguage } = text;
  if (!isLanguage(language) || !isLanguage(translationLanguage)) throw new Error('Idioma desconhecido em text');

  const rows = await db
    .select({
      id: sentence.id,
      variantId: sentence.variantId,
      original: sentence.original,
      translation: sentence.translation,
      startMs: sentence.startMs,
      endMs: sentence.endMs,
      // Só o áudio pronto e do próprio usuário toca.
      audioDurationMs: audioFile.durationMs,
    })
    .from(sentence)
    .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
    .leftJoin(audioFile, and(eq(audioFile.id, textVariant.audioFileId), eq(audioFile.userId, userId)))
    .where(eq(textVariant.textId, textId))
    .orderBy(asc(textVariant.position), asc(sentence.position));

  // As frases já nos cards não geram oferta (spec 4.7, D4).
  const carded = await db
    .select({ sentenceId: card.sentenceId })
    .from(card)
    .innerJoin(sentence, eq(sentence.id, card.sentenceId))
    .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
    .where(and(eq(card.userId, userId), eq(textVariant.textId, textId)));
  const inCards = new Set(carded.map((row) => row.sentenceId));

  const base = alias(word, 'base');
  const known = await db
    .select({ term: word.term, baseTerm: base.term })
    .from(word)
    .leftJoin(base, eq(base.id, word.baseWordId))
    .where(and(eq(word.userId, userId), eq(word.language, language)));
  const baseOf = new Map(known.map((row) => [row.term, row.baseTerm]));
  const hasTerm = (term: string) => baseOf.has(term);

  const units = new Map<string, Omit<TriageItem, 'suggestIgnore' | 'suggestBase' | 'times'>>();
  // Por termo da unidade: as aparições do próprio termo (a sugestão de nome) e a contagem com as formas.
  const occurrences = new Map<string, WordOccurrence[]>();
  const times = new Map<string, number>();
  const seen = new Set<string>();
  for (const row of rows) {
    const key = sentenceKey(row.original);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const found of extractWords(row.original, language)) {
      const unit = baseOf.get(found.term) ?? found.term;
      times.set(unit, (times.get(unit) ?? 0) + 1);
      const own = occurrences.get(found.term) ?? [];
      own.push({ sentence: row.original, term: found.term, surface: found.surface, start: found.start });
      occurrences.set(found.term, own);
      if (units.has(unit)) continue;
      const { audioDurationMs, ...fields } = row;
      units.set(unit, {
        term: unit,
        sentence: { ...fields, hasAudio: audioDurationMs !== null, inCards: inCards.has(fields.id) },
        start: found.start,
        end: found.end,
      });
    }
  }

  return {
    status: 'found',
    number: text.number,
    title: text.title,
    language,
    translationLanguage,
    items: [...units.values()].map((item) => ({
      ...item,
      times: times.get(item.term) ?? 0,
      suggestIgnore: suggestIgnore(occurrences.get(item.term) ?? [], language),
      suggestBase: suggestBase(item.term, language, hasTerm),
    })),
  };
}
