import { selectTexts } from '@/domain/playlist';
import type { TextSummary } from '@/domain/texts';
import { localDay } from '@/domain/timezones';
import {
  goalPanel,
  pickToday,
  REVIEW_CRITERION,
  type TodayData,
  type TodayFresh,
  type TodayOther,
  type TodayReviewItem,
  type TodayText,
} from '@/domain/today';
import { countTodayCards } from '../cards/review';
import { readPlayableTexts } from '../playlist/playable';
import { readGoalHistory, readStudyDays } from '../progress/days';
import { readSettings } from '../settings/settings';
import { type Executor, listTexts } from '../texts/texts';

// A Hoje de uma leitura só (spec 1.11, design 2.1; spec 3.2): a meta do dia com a ofensiva, a onda e a semana, o texto
// para continuar, os outros em andamento e os concluídos tocáveis da revisão. O relógio entra por parâmetro para o teste
// fixar a virada do dia. Em série: no teste a conexão é uma só (a transação) e o `pg` recusa consultas simultâneas nela.
export async function readToday(db: Executor, userId: string, now: Date = new Date()): Promise<TodayData> {
  const settings = await readSettings(db, userId);
  const today = localDay(now.toISOString(), settings.timezone);
  // D1: a mesma leitura e a mesma conta do Progresso, sobre todo o histórico (a ofensiva precisa dele).
  const history = await readGoalHistory(db, userId, settings.timezone);
  const days = await readStudyDays(db, userId, settings.timezone, today);
  const texts = await listTexts(db, userId);
  const playable = await readPlayableTexts(db, userId);
  const cards = await countTodayCards(db, userId, settings, now);
  const durationByText = new Map(playable.texts.map((text) => [text.textId, text.durationMs]));

  const pick = pickToday(texts);
  const summary = (text: TextSummary) => ({
    textId: text.id,
    number: text.number,
    title: text.title,
    phase: text.phase,
    sentenceCount: text.sentenceCount,
    durationMs: durationByText.get(text.id) ?? null,
  });
  const focus = pick.focus && {
    kind: pick.focus.kind,
    text: { ...summary(pick.focus.text), listens: pick.focus.text.listens } satisfies TodayText,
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
    ...goalPanel(days, history, today),
    hasTexts: texts.some((text) => !text.archived),
    focus: focus ?? null,
    others,
    fresh: pick.fresh === null ? null : (summary(pick.fresh) satisfies TodayFresh),
    cards: cards.newCount + cards.reviewCount === 0 ? null : cards,
    review: items.length === 0 ? null : { items, playbackRate: playable.playbackRate },
  };
}
