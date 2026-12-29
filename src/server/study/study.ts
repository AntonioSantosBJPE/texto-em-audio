import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import { SELF_ASSESSMENTS } from '@/domain/phase';
import { isPlaybackRate } from '@/domain/practice';
import { isLanguage } from '@/domain/settings';
import type { StudyPhaseChange, StudySentence, StudyTextResult, StudyVariant } from '@/domain/study';
import { PHASES } from '@/domain/texts';
import { DEFAULT_TIMEZONE, isTimezone } from '@/domain/timezones';
import {
  audioFile,
  card,
  listen,
  phaseChange,
  sentence,
  tag,
  textTable,
  textTag,
  textVariant,
  unravelPosition,
  userSettings,
} from '../db/schema';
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
      positionSentenceId: unravelPosition.sentenceId,
      positionSeenAt: unravelPosition.seenAt,
    })
    .from(textVariant)
    .leftJoin(audioFile, and(eq(audioFile.id, textVariant.audioFileId), eq(audioFile.userId, userId)))
    .leftJoin(unravelPosition, and(eq(unravelPosition.variantId, textVariant.id), eq(unravelPosition.userId, userId)))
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
  const cardRows =
    sentenceRows.length === 0
      ? []
      : await db
          .selectDistinctOn([card.sentenceId], { sentenceId: card.sentenceId })
          .from(card)
          .where(
            and(
              eq(card.userId, userId),
              inArray(
                card.sentenceId,
                sentenceRows.map((item) => item.id),
              ),
            ),
          );
  const inCards = new Set(cardRows.map((item) => item.sentenceId));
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

  // Do mais novo para o mais velho pela ordem de gravação, a mesma de `text.phase`: o horário do aparelho pode estar errado.
  const changeRows = await db
    .select()
    .from(phaseChange)
    .where(and(eq(phaseChange.textId, row.id), eq(phaseChange.userId, userId)))
    .orderBy(desc(phaseChange.receivedAt), desc(phaseChange.id));
  const phaseChanges = changeRows.map((item): StudyPhaseChange => {
    const from = PHASES.find((candidate) => candidate === item.fromPhase);
    const to = PHASES.find((candidate) => candidate === item.toPhase);
    const assessment = SELF_ASSESSMENTS.find((candidate) => candidate === item.selfAssessment) ?? null;
    if (from === undefined || to === undefined) throw new Error('Fase desconhecida em phase_change');
    return {
      id: item.id,
      fromPhase: from,
      toPhase: to,
      selfAssessment: assessment,
      changedAt: item.changedAt.toISOString(),
    };
  });

  // Sem linha em `user_settings` vale o padrão (1×).
  const [settingsRow] = await db
    .select({ rate: userSettings.defaultPlaybackRate, timezone: userSettings.timezone })
    .from(userSettings)
    .where(eq(userSettings.userId, userId));
  const defaultPlaybackRate = isPlaybackRate(settingsRow?.rate) ? settingsRow.rate : 1;
  const timezone = isTimezone(settingsRow?.timezone) ? settingsRow.timezone : DEFAULT_TIMEZONE;

  const variants = variantRows.map((variant): StudyVariant => {
    // Áudio pronto sempre tem duração (check do banco); pendente fica sem.
    const ready = variant.audioDurationMs !== null;
    return {
      id: variant.id,
      label: variant.label,
      audioFileId: ready ? variant.audioFileId : null,
      audioDurationMs: ready ? variant.audioDurationMs : null,
      savedPosition:
        variant.positionSeenAt === null
          ? null
          : { sentenceId: variant.positionSentenceId, seenAt: variant.positionSeenAt.toISOString() },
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
            inCards: inCards.has(item.id),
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
      createdAt: row.createdAt.toISOString(),
      phaseChanges,
      listens: { total: byPhase.reduce((sum, item) => sum + item.count, 0), byPhase },
      defaultPlaybackRate,
      timezone,
      variants,
    },
  };
}
