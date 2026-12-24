// A leitura da tela Progresso (spec 3.1, design 2.1): uma resposta que serve os quatro períodos. O período é conta do
// aparelho (`domain/progress/summary`). Em série: no teste a conexão é uma só.
import type { ProgressData, ProgressInput } from '@/domain/progress/contract';
import { localDay } from '@/domain/timezones';
import { readSettings } from '../settings/settings';
import type { Executor } from '../texts/texts';
import { mergeDays, readGoalHistory, readListenDays, readStudyDays } from './days';
import { readHasActivity, readPhaseCounts, readProgressTags } from './time';

export async function readProgress(
  db: Executor,
  userId: string,
  input: ProgressInput = {},
  now: Date = new Date(),
): Promise<ProgressData> {
  const { timezone } = await readSettings(db, userId);
  const tags = await readProgressTags(db, userId);
  // Tag que não existe (mais) é o Geral (D15).
  const tag = tags.find((item) => item.name === input.tag)?.name ?? null;
  const goal = await readGoalHistory(db, userId, timezone);
  const study = await readStudyDays(db, userId, timezone, tag);
  const listens = await readListenDays(db, userId, timezone, tag);
  return {
    status: 'ok',
    today: localDay(now.toISOString(), timezone),
    tag,
    tags,
    hasActivity: await readHasActivity(db, userId),
    goal,
    days: mergeDays(study, listens),
    // Palavras, cards e mais ouvidos são da fase 2 (T04).
    top: { '7d': [], '30d': [], '90d': [], tudo: [] },
    words: { now: 0, percent: null, series: [] },
    texts: await readPhaseCounts(db, userId, tag),
    cards: { total: 0, mature: 0 },
  };
}
