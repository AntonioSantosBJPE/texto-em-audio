import { beforeEach, describe, expect, it } from 'vitest';
import { localDay, TIMEZONE_NAMES } from '@/domain/timezones';
import { newId } from '@/shared/lib/id';
import { dailyGoalChange, listen, studySession, textTable, user } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { saveSettings } from '../settings/settings';
import { readGoalHistory, readListenDays, readStudyDays } from './days';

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
    expect(await readStudyDays(getDb(), me, timezone, '2027-12-31')).toEqual(
      [...expected].map(([day, seconds]) => ({ day, seconds })),
    );
  });

  it('sessão e escuta de um relógio adiantado, na virada, entram em hoje, no fuso da conta', async () => {
    const textId = newId();
    await getDb()
      .insert(textTable)
      .values({ id: textId, userId: me, number: 1, title: 't', language: 'en', translationLanguage: 'pt-BR' });
    // 23h58 de 10/03 em Recife; o aparelho já marca 00h02 de 11. Em Noronha, uma hora à frente, os dois são dia 11.
    for (const at of ['2027-03-11T02:58:00Z', '2027-03-11T03:02:00Z']) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      await getDb()
        .insert(studySession)
        .values({
          id: newId(),
          userId: me,
          mode: 'cards',
          startedAt: new Date(at),
          endedAt: new Date(at),
          activeSeconds: 60,
        });
      await getDb()
        .insert(listen)
        .values({ id: newId(), userId: me, textId, phase: 'new', source: 'study', listenedAt: new Date(at) });
    }
    expect(await readStudyDays(getDb(), me, 'America/Recife', '2027-03-10')).toEqual([
      { day: '2027-03-10', seconds: 120 },
    ]);
    expect(await readListenDays(getDb(), me, 'America/Recife', '2027-03-10')).toEqual([
      { day: '2027-03-10', listens: 2, audioMs: 0 },
    ]);
    expect(await readStudyDays(getDb(), me, 'America/Noronha', '2027-03-11')).toEqual([
      { day: '2027-03-11', seconds: 120 },
    ]);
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
