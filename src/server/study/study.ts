import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { isPlaybackRate } from '@/domain/practice';
import { isLanguage } from '@/domain/settings';
import type { StudySentence, StudyTextResult, StudyVariant } from '@/domain/study';
import { PHASES } from '@/domain/texts';
import { audioFile, listen, sentence, tag, textTable, textTag, textVariant, userSettings } from '../db/schema';
import type { Executor } from '../texts/texts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// O texto inteiro para estudar, arquivado inclusive. ID que nem é UUID, texto que não existe, apagado e de outro
// usuário dão o mesmo resultado, sem dado nenhum. O áudio só conta se também é do usuário e está pronto.
export async function readStudyText(db: Executor, userId: string, id: string): Promise<StudyTextResult> {
  if (!UUID.test(id)) return { status: 'not-found' };
  const [row] = await db
    .select()
    .from(textTable)
    .where(and(eq(textTable.id, id), eq(textTable.userId, userId)));
  if (!row) return { status: 'not-found' };
  const phase = PHASES.find((candidate) => candidate === row.phase);
  if (!isLanguage(row.language) || !isLanguage(row.translationLanguage) || phase === undefined) {
    throw new Error('Idioma ou fase desconhecidos em text');
  }

  const variantRows = await db
    .select({
      id: textVariant.id,
      label: textVariant.label,
      audioFileId: audioFile.id,
      audioDurationMs: audioFile.durationMs,
    })
    .from(textVariant)
    .leftJoin(audioFile, and(eq(audioFile.id, textVariant.audioFileId), eq(audioFile.userId, userId)))
    .where(eq(textVariant.textId, row.id))
    .orderBy(asc(textVariant.position));
  const sentenceRows =
    variantRows.length === 0
      ? []
      : await db
          .select()
          .from(sentence)
          .where(
            inArray(
              sentence.variantId,
              variantRows.map((variant) => variant.id),
            ),
          )
          .orderBy(asc(sentence.position));
  const tagRows = await db
    .select({ name: tag.name })
    .from(textTag)
    .innerJoin(tag, eq(tag.id, textTag.tagId))
    .where(eq(textTag.textId, row.id))
    .orderBy(asc(textTag.position));

  const listenRows = await db
    .select({ phase: listen.phase, count: count() })
    .from(listen)
    .where(and(eq(listen.textId, row.id), eq(listen.userId, userId)))
    .groupBy(listen.phase);
  const byPhase = PHASES.flatMap((candidate) => {
    const found = listenRows.find((item) => item.phase === candidate);
    return found ? [{ phase: candidate, count: found.count }] : [];
  });

  // Sem linha em `user_settings` vale o padrão (1×).
  const [settingsRow] = await db
    .select({ rate: userSettings.defaultPlaybackRate })
    .from(userSettings)
    .where(eq(userSettings.userId, userId));
  const defaultPlaybackRate = isPlaybackRate(settingsRow?.rate) ? settingsRow.rate : 1;

  const variants = variantRows.map((variant): StudyVariant => {
    // Áudio pronto sempre tem duração (check do banco); pendente fica sem.
    const ready = variant.audioDurationMs !== null;
    return {
      id: variant.id,
      label: variant.label,
      audioFileId: ready ? variant.audioFileId : null,
      audioDurationMs: ready ? variant.audioDurationMs : null,
      sentences: sentenceRows
        .filter((item) => item.variantId === variant.id)
        .map(
          (item): StudySentence => ({
            id: item.id,
            original: item.original,
            endsParagraph: item.endsParagraph,
            translation: item.translation,
            note: item.note,
            startMs: item.startMs,
            endMs: item.endMs,
          }),
        ),
    };
  });
  return {
    status: 'found',
    text: {
      id: row.id,
      number: row.number,
      title: row.title,
      sourceUrl: row.sourceUrl,
      language: row.language,
      translationLanguage: row.translationLanguage,
      phase,
      notes: row.notes,
      tags: tagRows.map((item) => item.name),
      archived: row.archivedAt !== null,
      listens: { total: byPhase.reduce((sum, item) => sum + item.count, 0), byPhase },
      defaultPlaybackRate,
      variants,
    },
  };
}
