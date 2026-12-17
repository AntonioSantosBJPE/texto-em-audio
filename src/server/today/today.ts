import { and, eq, gte, lt, sum } from 'drizzle-orm';
import { selectTexts } from '@/domain/playlist';
import {
  dayWindow,
  minutesFromSeconds,
  pickToday,
  REVIEW_CRITERION,
  type TodayData,
  type TodayOther,
  type TodayReviewItem,
  type TodayText,
} from '@/domain/today';
import { studySession } from '../db/schema';
import { readPlayableTexts } from '../playlist/playable';
import { readSettings } from '../settings/settings';
import { type Executor, listTexts } from '../texts/texts';

// A Hoje de uma leitura só (spec 1.11, design 2.1): minutos do dia no fuso de Ajustes, meta, o texto para continuar, os
// outros em andamento e os concluídos tocáveis da revisão. O relógio entra por parâmetro para o teste fixar a virada do
// dia. Em série: no teste a conexão é uma só (a transação) e o `pg` recusa consultas simultâneas nela.
export async function readToday(db: Executor, userId: string, now: Date = new Date()): Promise<TodayData> {
  const settings = await readSettings(db, userId);
  const window = dayWindow(now.getTime(), settings.timezone);
  // O fuso nunca vai ao SQL: a janela é calculada em instantes e a sessão vale no dia em que começou (arquitetura §5).
  const [total] = await db
    .select({ seconds: sum(studySession.activeSeconds) })
    .from(studySession)
    .where(
      and(
        eq(studySession.userId, userId),
        gte(studySession.startedAt, new Date(window.startMs)),
        lt(studySession.startedAt, new Date(window.endMs)),
      ),
    );
  const texts = await listTexts(db, userId);
  const playable = await readPlayableTexts(db, userId);
  const durationByText = new Map(playable.texts.map((text) => [text.textId, text.durationMs]));

  const pick = pickToday(texts);
  const focus = pick.focus && {
    kind: pick.focus.kind,
    text: {
      textId: pick.focus.text.id,
      number: pick.focus.text.number,
      title: pick.focus.text.title,
      phase: pick.focus.text.phase,
      listens: pick.focus.text.listens,
      sentenceCount: pick.focus.text.sentenceCount,
      durationMs: durationByText.get(pick.focus.text.id) ?? null,
    } satisfies TodayText,
  };
  const others = pick.others.map(
    (text): TodayOther => ({
      textId: text.id,
      number: text.number,
      title: text.title,
      phase: text.phase,
      listens: text.listens,
    }),
  );
  const items = selectTexts(playable.texts, REVIEW_CRITERION).map(
    (text): TodayReviewItem => ({
      textId: text.textId,
      number: text.number,
      variantId: text.variantId,
      durationMs: text.durationMs,
    }),
  );

  return {
    status: 'ok',
    nowIso: now.toISOString(),
    timezone: settings.timezone,
    goalMinutes: settings.dailyGoalMinutes,
    minutes: minutesFromSeconds(Number(total?.seconds ?? 0)),
    hasTexts: texts.some((text) => !text.archived),
    focus: focus ?? null,
    others,
    review: items.length === 0 ? null : { items, playbackRate: playable.playbackRate },
  };
}
