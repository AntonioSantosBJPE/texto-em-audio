import { and, asc, count, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { PlayableText } from '@/domain/playlist';
import { isPlaybackRate, type PlaybackRate } from '@/domain/practice';
import { PHASES } from '@/domain/texts';
import { audioFile, listen, tag, textTable, textTag, textVariant, userSettings } from '../db/schema';
import type { Executor } from '../texts/texts';

export type PlayableTexts = { status: 'ok'; texts: PlayableText[]; playbackRate: PlaybackRate };

// Os textos que a Ouvir pode tocar (spec 1.10, D2, D3): do dono, não arquivados e com áudio pronto, com o áudio da primeira
// variante (por posição) que o tem. Uma consulta principal e duas agrupadas, sem N+1. Nunca devolve URL: quem toca pede por
// `readPlayableAudios`, que confere o dono de novo. Por número ascendente, sem teto (a regra pura limita a fila).
export async function readPlayableTexts(db: Executor, userId: string): Promise<PlayableTexts> {
  const rows = await db
    .selectDistinctOn([textTable.id], {
      textId: textTable.id,
      number: textTable.number,
      title: textTable.title,
      phase: textTable.phase,
      variantId: textVariant.id,
      durationMs: audioFile.durationMs,
    })
    .from(textVariant)
    .innerJoin(textTable, eq(textTable.id, textVariant.textId))
    .innerJoin(audioFile, eq(audioFile.id, textVariant.audioFileId))
    .where(
      and(
        eq(textTable.userId, userId),
        isNull(textTable.archivedAt),
        eq(audioFile.userId, userId),
        eq(audioFile.status, 'ready'),
        isNotNull(audioFile.durationMs),
      ),
    )
    .orderBy(textTable.id, asc(textVariant.position));

  const textIds = rows.map((row) => row.textId);
  // Em série: no teste a conexão é uma só (a transação) e o `pg` recusa consultas simultâneas nela.
  const tagRows =
    textIds.length === 0
      ? []
      : await db
          .select({ textId: textTag.textId, name: tag.name })
          .from(textTag)
          .innerJoin(tag, eq(tag.id, textTag.tagId))
          .where(and(inArray(textTag.textId, textIds), eq(tag.userId, userId)))
          .orderBy(asc(textTag.position));
  const listenRows =
    textIds.length === 0
      ? []
      : await db
          .select({ textId: listen.textId, total: count() })
          .from(listen)
          .where(and(inArray(listen.textId, textIds), eq(listen.userId, userId)))
          .groupBy(listen.textId);
  const [settings] = await db
    .select({ rate: userSettings.defaultPlaybackRate })
    .from(userSettings)
    .where(eq(userSettings.userId, userId));

  const tagsByText = new Map<string, string[]>();
  for (const row of tagRows) tagsByText.set(row.textId, [...(tagsByText.get(row.textId) ?? []), row.name]);
  const listensByText = new Map(listenRows.map((row) => [row.textId, row.total]));

  const texts = rows
    .map((row): PlayableText => {
      // O banco só guarda fases que passaram pela regra, e a consulta já exige duração; a checagem protege linha editada à mão.
      const phase = PHASES.find((candidate) => candidate === row.phase);
      if (phase === undefined) throw new Error('Fase desconhecida em text');
      if (row.durationMs === null) throw new Error('Áudio pronto sem duração');
      return {
        textId: row.textId,
        number: row.number,
        title: row.title,
        phase,
        tags: tagsByText.get(row.textId) ?? [],
        variantId: row.variantId,
        durationMs: row.durationMs,
        listens: listensByText.get(row.textId) ?? 0,
      };
    })
    .sort((a, b) => a.number - b.number);
  const rate = settings?.rate;
  return { status: 'ok', texts, playbackRate: isPlaybackRate(rate) ? rate : 1 };
}
