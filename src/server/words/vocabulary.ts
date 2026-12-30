import { sql } from 'drizzle-orm';
import type { TextVocabulary } from '@/domain/words/count';
import type { Executor } from '../texts/texts';

// Os totais de cada texto não arquivado que tem palavra que conta (spec 4.8, D1). O grupo é o da base e conta uma vez por
// texto, com o status dela, mesmo que ela não esteja nele; as ignoradas ficam fora. Uma linha por texto, numa consulta só.
export async function readVocabularyByText(db: Executor, userId: string): Promise<TextVocabulary[]> {
  const { rows } = await db.execute<TextVocabulary>(sql`
    with units as (
      select distinct o.text_id, coalesce(w.base_word_id, w.id) as word_id
      from text t
      join word_occurrence o on o.text_id = t.id
      join word w on w.id = o.word_id and w.user_id = ${userId}
      where t.user_id = ${userId} and t.archived_at is null
    )
    select u.text_id as "textId",
      count(*) filter (where g.status = 'known')::int as known,
      count(*) filter (where g.status = 'learning')::int as learning,
      count(*) filter (where g.status = 'new')::int as new
    from units u join word g on g.id = u.word_id and g.user_id = ${userId}
    where g.status <> 'ignored'
    group by u.text_id
  `);
  return rows;
}
