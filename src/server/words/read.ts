import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import type { Language } from '@/domain/settings';
import { isLanguage } from '@/domain/settings';
import type { Word } from '@/domain/words/ops';
import { tag, textTable, textTag, word } from '../db/schema';
import { readSettings } from '../settings/settings';
import type { Executor } from '../texts/texts';
import { toStatus } from './status';

export type TextWords =
  // `texts`: em quantos textos o termo aparece. `inText` falso: a base de uma forma do texto que não está nele.
  | { status: 'found'; language: Language; words: (Word & { inText: boolean; texts: number })[] }
  | { status: 'not-found' };

export type DictionaryWord = Word & {
  // Na base, do grupo inteiro (sem repetir); na forma, só os dela.
  texts: number;
  sentences: number;
  createdAt: string;
  // Posições em `Dictionary.tags`.
  tags: number[];
};

export type Dictionary = {
  language: Language;
  // Os idiomas em que há palavra.
  languages: Language[];
  tags: string[];
  words: DictionaryWord[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type WordRow = { term: string; status: string; base_term: string | null; meaning: string };

const toWord = (row: WordRow): Word => ({
  term: row.term,
  status: toStatus(row.status),
  baseTerm: row.base_term,
  meaning: row.meaning,
});

function toLanguage(value: string): Language {
  if (!isLanguage(value)) throw new Error('Idioma desconhecido');
  return value;
}

// Texto que não existe, ID que nem é UUID e texto de outro usuário dão o mesmo resultado.
export async function readTextWords(db: Executor, userId: string, textId: string): Promise<TextWords> {
  if (!UUID.test(textId)) return { status: 'not-found' };
  const [text] = await db
    .select({ language: textTable.language })
    .from(textTable)
    .where(and(eq(textTable.id, textId), eq(textTable.userId, userId)));
  if (!text) return { status: 'not-found' };
  const { rows } = await db.execute<WordRow & { in_text: boolean; texts: number }>(sql`
    with here as (
      select distinct w.id, w.base_word_id from word_occurrence o join word w on w.id = o.word_id
      where o.text_id = ${textId} and w.user_id = ${userId}
    ), wanted as (
      select id from here union select base_word_id from here where base_word_id is not null
    )
    select w.term, w.status, b.term as base_term, w.meaning,
      w.id in (select id from here) as in_text,
      (select count(distinct o.text_id)::int from word_occurrence o where o.word_id = w.id) as texts
    from wanted join word w on w.id = wanted.id left join word b on b.id = w.base_word_id
    order by w.term
  `);
  return {
    status: 'found',
    language: toLanguage(text.language),
    words: rows.map((row) => ({ ...toWord(row), inText: row.in_text, texts: row.texts })),
  };
}

// As tags do usuário e, por texto, as posições delas na lista.
async function readTags(db: Executor, userId: string) {
  const names = await db
    .select({ id: tag.id, name: tag.name })
    .from(tag)
    .where(eq(tag.userId, userId))
    .orderBy(asc(tag.name));
  const position = new Map(names.map((row, index) => [row.id, index]));
  const links = await db
    .select({ textId: textTag.textId, tagId: textTag.tagId })
    .from(textTag)
    .innerJoin(tag, eq(tag.id, textTag.tagId))
    .where(eq(tag.userId, userId));
  const byText = new Map<string, number[]>();
  for (const { textId, tagId } of links) {
    const index = position.get(tagId);
    if (index === undefined) continue;
    const list = byText.get(textId) ?? [];
    list.push(index);
    byText.set(textId, list);
  }
  return { names: names.map((row) => row.name), byText };
}

// O padrão de Ajustes; sem palavra nele, o idioma que mais tem.
async function defaultLanguage(db: Executor, userId: string, withWords: { language: string }[]): Promise<Language> {
  const preferred = (await readSettings(db, userId)).defaultTextLanguage;
  const most = withWords[0];
  if (most === undefined || withWords.some((row) => row.language === preferred)) return preferred;
  return toLanguage(most.language);
}

// Todas as palavras de um idioma (sem idioma, o de `defaultLanguage`); busca, filtro e ordem ficam no navegador.
export async function readDictionary(db: Executor, userId: string, requested?: Language): Promise<Dictionary> {
  const languageRows = await db
    .select({ language: word.language })
    .from(word)
    .where(eq(word.userId, userId))
    .groupBy(word.language)
    .orderBy(desc(count()), asc(word.language));
  const language = requested ?? (await defaultLanguage(db, userId, languageRows));
  const tags = await readTags(db, userId);
  // Cada ocorrência conta para a palavra e, se ela for forma, também para a base.
  const { rows } = await db.execute<WordRow & { created_at: string; sentences: number; text_ids: string[] | null }>(sql`
    with mine as (
      select id, term, status, base_word_id, meaning, created_at from word
      where user_id = ${userId} and language = ${language}
    ), seen as (
      select o.word_id, m.base_word_id, o.sentence_id, o.text_id
      from word_occurrence o join mine m on m.id = o.word_id
    ), counted as (
      select id, count(distinct sentence_id)::int as sentences, array_agg(distinct text_id) as text_ids
      from (
        select word_id as id, sentence_id, text_id from seen
        union all
        select base_word_id, sentence_id, text_id from seen where base_word_id is not null
      ) g
      group by id
    )
    select m.term, m.status, b.term as base_term, m.meaning, m.created_at,
      coalesce(c.sentences, 0) as sentences, c.text_ids
    from mine m
    left join mine b on b.id = m.base_word_id
    left join counted c on c.id = m.id
    order by m.term
  `);
  return {
    language,
    languages: languageRows.map((row) => toLanguage(row.language)),
    tags: tags.names,
    words: rows.map((row) => {
      const textIds = row.text_ids ?? [];
      return {
        ...toWord(row),
        texts: textIds.length,
        sentences: row.sentences,
        createdAt: new Date(row.created_at).toISOString(),
        tags: [...new Set(textIds.flatMap((id) => tags.byText.get(id) ?? []))].sort((a, b) => a - b),
      };
    }),
  };
}
