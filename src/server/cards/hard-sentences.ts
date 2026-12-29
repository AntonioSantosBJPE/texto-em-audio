// As frases difíceis (spec 4.4): lista, quantidade e treino saem de `readRows`, calculada das respostas a cada leitura.
import { sql } from 'drizzle-orm';
import {
  HARD_CLEAR_HITS,
  HARD_MIN_DAYS,
  HARD_WINDOW_DAYS,
  type HardCount,
  type HardList,
  type HardRow,
  type HardText,
  type HardTraining,
  hardIn,
  trainingPick,
} from '@/domain/hard-sentences';
import { parseScope, resolveScope } from '@/domain/review-scope';
import type { Settings } from '@/domain/settings';
import { dayWindow } from '@/domain/today';
import { audioFile, card, cardReviewCounted, sentence, tag, textTable, textTag, textVariant } from '../db/schema';
import { studiedDaySql } from '../progress/days';
import { readSettings } from '../settings/settings';
import type { Executor } from '../texts/texts';
import { isKindEnabled, readCandidates } from './review';

const enabledKinds = (settings: Settings) =>
  sql.param((['listening', 'reading'] as const).filter((kind) => isKindEnabled({ kind }, settings)));

// A primeira resposta normal de cada card em cada dia da janela (D1, D3). O card novo (D4) sai só depois, ou o passo
// seguinte do mesmo dia passaria por primeira.
function firstAnswers(userId: string, { timezone }: Settings, now: Date) {
  const today = dayWindow(now.getTime(), timezone).day;
  return sql`
    select distinct on (card_id, day) card_id, day, rating, round
    from (
      select card_id, round, rating, reviewed_at, ${studiedDaySql(sql`reviewed_at`, timezone, today)} as day
      from ${cardReviewCounted}
      where user_id = ${userId} and round is not null and card_id is not null
        and reviewed_at >= (${today}::date - ${HARD_WINDOW_DAYS - 1}::int)::timestamp at time zone ${timezone}
    ) as answers
    order by card_id, day, reviewed_at, round
  `;
}

// `days` junta os dois tipos (D2); `hits` são os dias depois do último erro do card, todos de acerto (D6). Mais erros
// primeiro, depois o erro mais recente e a ordem do texto (D8).
async function readRows(db: Executor, userId: string, settings: Settings, now: Date): Promise<HardRow[]> {
  const { rows } = await db.execute<HardRow>(sql`
    with firsts as (${firstAnswers(userId, settings, now)}), marked as (
      select card_id, day, rating, max(day) filter (where rating = 1) over (partition by card_id) as last_error
      from firsts
      where round > 0
    ), mine as (
      select c.id as card_id, c.sentence_id, c.kind, marked.day, marked.rating, marked.last_error
      from marked
      inner join ${card} c on c.id = marked.card_id and c.user_id = ${userId}
      where c.kind = any(${enabledKinds(settings)}::text[])
    ), per_card as (
      select sentence_id, card_id, kind,
        (count(*) filter (where rating = 1))::int as errors,
        (count(*) filter (where day > last_error))::int as hits
      from mine
      group by sentence_id, card_id, kind
      having count(*) filter (where rating = 1) > 0
    ), per_sentence as (
      select sentence_id, max(last_error) as last_error
      from mine
      group by sentence_id
      having count(distinct day) filter (where rating = 1) >= ${HARD_MIN_DAYS}
    )
    select s.id as "sentenceId", t.id as "textId", v.id as "variantId", t.number as "textNumber", t.title as "textTitle", t.language, t.translation_language as "translationLanguage",
      s.position as "sentencePosition", s.original, s.translation, s.start_ms as "startMs", s.end_ms as "endMs",
      a.status is not distinct from 'ready' as "hasAudio",
      json_agg(json_build_object(
        'kind', k.kind, 'cardId', k.card_id, 'errors', k.errors, 'cleared', k.hits >= ${HARD_CLEAR_HITS}::int
      ) order by k.kind) as kinds
    from per_sentence p
    inner join per_card k on k.sentence_id = p.sentence_id
    inner join ${sentence} s on s.id = p.sentence_id
    inner join ${textVariant} v on v.id = s.variant_id
    inner join ${textTable} t on t.id = v.text_id and t.user_id = ${userId} and t.archived_at is null
    left join ${audioFile} a on a.id = v.audio_file_id and a.user_id = ${userId}
    group by s.id, v.id, t.id, a.status, p.last_error
    having bool_or(k.hits < ${HARD_CLEAR_HITS}::int)
    order by sum(k.errors) desc, p.last_error desc, t.number, v.position, s.position, s.id
  `);
  return rows;
}

// Os textos não arquivados com card de tipo ligado: o mesmo universo dos Cards, sem ler o baralho.
async function readFilterTexts(db: Executor, userId: string, settings: Settings): Promise<HardText[]> {
  const { rows } = await db.execute<HardText>(sql`
    select t.id as "textId", t.number, t.title,
      array(
        select g.name from ${textTag} tt
        inner join ${tag} g on g.id = tt.tag_id and g.user_id = ${userId}
        where tt.text_id = t.id
        order by tt.position
      ) as tags
    from ${textTable} t
    where t.user_id = ${userId} and t.archived_at is null and exists (
      select 1 from ${textVariant} v
      inner join ${sentence} s on s.variant_id = v.id
      inner join ${card} c on c.sentence_id = s.id
      where v.text_id = t.id and c.user_id = ${userId} and c.kind = any(${enabledKinds(settings)}::text[])
    )
    order by t.number
  `);
  return rows;
}

export async function readHardRows(db: Executor, userId: string, now: Date = new Date()): Promise<HardRow[]> {
  return await readRows(db, userId, await readSettings(db, userId), now);
}

export async function readHardSentences(db: Executor, userId: string, now: Date = new Date()): Promise<HardList> {
  const settings = await readSettings(db, userId);
  const rows = await readRows(db, userId, settings, now);
  const texts = await readFilterTexts(db, userId, settings);
  // Só a tela sem nenhuma frase precisa perguntar: havendo linha, há respostas.
  if (rows.length > 0) return { status: 'ok', rows, texts, enough: true };
  const { rows: found } = await db.execute<{ enough: boolean }>(sql`
    select count(distinct day) >= ${HARD_MIN_DAYS}::int as enough
    from (${firstAnswers(userId, settings, now)}) as firsts
    where round > 0
  `);
  return { status: 'ok', rows, texts, enough: found[0]?.enough === true };
}

export async function readHardCount(db: Executor, userId: string, now: Date = new Date()): Promise<HardCount> {
  return { status: 'ok', count: (await readHardRows(db, userId, now)).length };
}

// O treino (D12, D14) refaz a regra e o filtro da tela a cada vez.
export async function readHardTraining(
  db: Executor,
  userId: string,
  filter: { tag?: string | undefined; numbers?: readonly number[] | undefined },
  now: Date = new Date(),
): Promise<HardTraining> {
  const settings = await readSettings(db, userId);
  const rows = await readRows(db, userId, settings, now);
  const texts = await readFilterTexts(db, userId, settings);
  const scope = parseScope({ tag: filter.tag, textos: filter.numbers?.join(',') });
  const { cardIds } = trainingPick(hardIn(rows, resolveScope(scope, texts).textIds));
  if (cardIds.length === 0) return { status: 'ok', cards: [] };
  return { status: 'ok', cards: await readCandidates(db, userId, { cardIds }) };
}
