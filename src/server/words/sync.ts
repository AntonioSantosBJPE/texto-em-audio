import { and, asc, eq, isNull, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Language } from '@/domain/settings';
import { sentenceKey } from '@/domain/words/count';
import { extractWords } from '@/domain/words/extract';
import { newId } from '@/shared/lib/id';
import { sentence, textTable, textVariant, word, wordOccurrence, wordStatusChange } from '../db/schema';
import type { Executor } from '../texts/texts';

export type SentenceSource = { id: string; original: string };

// Frases do texto na ordem de leitura: a primeira de cada grupo de iguais é a que conta (D6).
export async function readSentenceSources(db: Executor, userId: string, textId: string): Promise<SentenceSource[]> {
  return db
    .select({ id: sentence.id, original: sentence.original })
    .from(sentence)
    .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
    .innerJoin(textTable, eq(textTable.id, textVariant.textId))
    .where(and(eq(textVariant.textId, textId), eq(textTable.userId, userId)))
    .orderBy(asc(textVariant.position), asc(sentence.position));
}

// Lido antes de salvar ou apagar o texto: as frases que saem levam as ocorrências por cascata.
export async function linkedWordIds(db: Executor, userId: string, textId: string): Promise<string[]> {
  const rows = await db
    .selectDistinctOn([wordOccurrence.wordId], { wordId: wordOccurrence.wordId })
    .from(wordOccurrence)
    .where(and(eq(wordOccurrence.textId, textId), eq(wordOccurrence.userId, userId)));
  return rows.map((row) => row.wordId);
}

// Sentença -> termo -> vezes.
function wordsBySentence(sources: SentenceSource[], language: Language): Map<string, Map<string, number>> {
  const seen = new Set<string>();
  const bySentence = new Map<string, Map<string, number>>();
  for (const { id, original } of sources) {
    const key = sentenceKey(original);
    if (seen.has(key)) continue;
    seen.add(key);
    const times = new Map<string, number>();
    for (const { term } of extractWords(original, language)) times.set(term, (times.get(term) ?? 0) + 1);
    bySentence.set(id, times);
  }
  return bySentence;
}

// Cria as palavras que faltam e devolve o ID de cada termo. Vetores no lugar de uma lista de valores: um texto longo
// tem milhares de linhas, e montar a instrução linha a linha custaria mais que gravá-las.
async function ensureWords(db: Executor, userId: string, language: Language, terms: string[]) {
  await db.execute(sql`
    insert into ${word} (id, user_id, language, term, updated_at)
    select new.id, ${userId}, ${language}, new.term, now()
    from unnest(${sql.param(terms.map(() => newId()))}::uuid[], ${sql.param(terms)}::text[]) as new(id, term)
    on conflict (user_id, language, term) do nothing
  `);
  const rows = await db
    .select({ id: word.id, term: word.term })
    .from(word)
    .where(
      and(eq(word.userId, userId), eq(word.language, language), sql`${word.term} = any(${sql.param(terms)}::text[])`),
    );
  return new Map(rows.map((row) => [row.term, row.id]));
}

// Acerta as ocorrências com as frases gravadas, escrevendo só o que mudou. Roda na transação do Salvar, sob a trava do
// usuário. `before` são as palavras do texto antes da gravação (`linkedWordIds`).
export async function syncTextWords(
  db: Executor,
  userId: string,
  textId: string,
  language: Language,
  sources: SentenceSource[],
  before: string[],
): Promise<void> {
  const bySentence = wordsBySentence(sources, language);
  const terms = [...new Set([...bySentence.values()].flatMap((times) => [...times.keys()]))];
  const ids = await ensureWords(db, userId, language, terms);

  const current = await db
    .select({ sentenceId: wordOccurrence.sentenceId, wordId: wordOccurrence.wordId, times: wordOccurrence.times })
    .from(wordOccurrence)
    .where(and(eq(wordOccurrence.textId, textId), eq(wordOccurrence.userId, userId)));
  const leftover = new Map(current.map((row) => [`${row.sentenceId} ${row.wordId}`, row]));
  const changed: { sentenceId: string; wordId: string; times: number }[] = [];
  const linked = new Set<string>();
  for (const [sentenceId, words] of bySentence) {
    for (const [term, times] of words) {
      const wordId = ids.get(term);
      if (wordId === undefined) throw new Error('Palavra não gravada');
      const key = `${sentenceId} ${wordId}`;
      if (leftover.get(key)?.times !== times) changed.push({ sentenceId, wordId, times });
      leftover.delete(key);
      linked.add(wordId);
    }
  }

  const gone = [...leftover.values()];
  if (gone.length > 0) {
    await db.execute(sql`
      delete from ${wordOccurrence}
      where user_id = ${userId} and (sentence_id, word_id) in (
        select * from unnest(
          ${sql.param(gone.map((row) => row.sentenceId))}::uuid[], ${sql.param(gone.map((row) => row.wordId))}::uuid[]
        )
      )
    `);
  }
  if (changed.length > 0) {
    await db.execute(sql`
      insert into ${wordOccurrence} (sentence_id, word_id, user_id, text_id, times)
      select new.sentence_id, new.word_id, ${userId}, ${textId}, new.times
      from unnest(
        ${sql.param(changed.map((row) => row.sentenceId))}::uuid[],
        ${sql.param(changed.map((row) => row.wordId))}::uuid[],
        ${sql.param(changed.map((row) => row.times))}::int[]
      ) as new(sentence_id, word_id, times)
      on conflict (sentence_id, word_id) do update set times = excluded.times
    `);
  }
  // Só quem deixou o texto pode ter ficado sem lugar.
  await pruneWords(
    db,
    userId,
    before.filter((id) => !linked.has(id)),
  );
}

// D4: a palavra que não está mais em texto nenhum e em que o usuário nunca mexeu deixa de existir. Fica quem tem
// status, significado, nota, base, formas ou histórico (como palavra ou como base).
export async function pruneWords(db: Executor, userId: string, candidates: string[]): Promise<void> {
  if (candidates.length === 0) return;
  const form = alias(word, 'form');
  await db.delete(word).where(
    and(
      eq(word.userId, userId),
      sql`${word.id} = any(${sql.param(candidates)}::uuid[])`,
      eq(word.status, 'new'),
      eq(word.meaning, ''),
      eq(word.note, ''),
      isNull(word.baseWordId),
      notExists(db.select({ one: sql`1` }).from(wordOccurrence).where(eq(wordOccurrence.wordId, word.id))),
      notExists(db.select({ one: sql`1` }).from(form).where(eq(form.baseWordId, word.id))),
      notExists(
        db
          .select({ one: sql`1` })
          .from(wordStatusChange)
          .where(or(eq(wordStatusChange.wordId, word.id), eq(wordStatusChange.baseWordId, word.id))),
      ),
    ),
  );
}
