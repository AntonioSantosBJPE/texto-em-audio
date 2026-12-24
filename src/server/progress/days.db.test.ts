import { beforeEach, describe, expect, it } from 'vitest';
import { localDay, TIMEZONE_NAMES } from '@/domain/timezones';
import { newId } from '@/shared/lib/id';
import { dailyGoalChange, studySession, user } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { saveSettings } from '../settings/settings';
import { readGoalHistory, readStudyDays } from './days';

describe('C-01: o dia no banco é o mesmo do domínio', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = newId();
    await getDb()
      .insert(user)
      .values({ id: me, name: 'eu', email: `${me}@exemplo.com` });
  });

  // Um segundo antes e no instante da virada de cada fuso (UTC-2 a UTC-5).
  const instants = ['01:59:59', '02:00:00', '02:59:59', '03:00:00', '03:59:59', '04:00:00', '04:59:59', '05:00:00'].map(
    (time) => `2027-03-01T${time}.000Z`,
  );

  it.each(TIMEZONE_NAMES)('%s: a sessão fica no dia de `localDay`, também na virada', async (timezone) => {
    for (const [index, at] of instants.entries()) {
      // Segundos diferentes por sessão: a soma do dia diz quais caíram nele. Em série, a conexão do teste é uma.
      // biome-ignore lint/performance/noAwaitInLoops: idem
      await getDb()
        .insert(studySession)
        .values({
          id: newId(),
          userId: me,
          mode: 'cards',
          startedAt: new Date(at),
          endedAt: new Date(at),
          activeSeconds: 2 ** index,
        });
    }
    const expected = new Map<string, number>();
    for (const [index, at] of instants.entries()) {
      const day = localDay(at, timezone);
      expected.set(day, (expected.get(day) ?? 0) + 2 ** index);
    }
    expect(expected.size).toBe(2);
    expect(await readStudyDays(getDb(), me, timezone)).toEqual(
      [...expected].map(([day, seconds]) => ({ day, seconds })),
    );
  });

  it('a meta de origem e as mudanças vêm no dia do fuso, na ordem em que foram feitas', async () => {
    await saveSettings(getDb(), me, { dailyGoalMinutes: 40 });
    await getDb().delete(dailyGoalChange);
    const change = (fromMinutes: number, toMinutes: number, at: string) =>
      getDb()
        .insert(dailyGoalChange)
        .values({ id: newId(), userId: me, fromMinutes, toMinutes, changedAt: new Date(at) });
    await change(30, 40, '2027-03-05T12:00:00Z');
    await change(20, 30, '2027-03-02T03:30:00Z');
    expect(await readGoalHistory(getDb(), me, 'America/Manaus')).toEqual({
      current: 40,
      changes: [
        { day: '2027-03-01', from: 20, to: 30 },
        { day: '2027-03-05', from: 30, to: 40 },
      ],
    });
  });
});
