import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_KEYS,
  type AchievementProgress,
  firstDaysDone,
  lastAchievement,
  nextAchievement,
} from './achievements';
import type { GoalHistory } from './progress/contract';
import { firstStreakDays } from './progress/days';
import { firstDaysKnown, wordsCurve } from './progress/words-curve';
import type { WordStatus } from './words/count';

const ZERO: AchievementProgress = {
  texts: 0,
  listens: 0,
  audioMs: 0,
  words: 0,
  streak: 0,
  answers: 0,
  answerDays: 0,
};
const earned = (key: string, day = '2027-01-01') => ({ key, day, seen: false });

describe('C-05: o catálogo', () => {
  it('são os 16 marcos da D10, nesta ordem', () => {
    expect(ACHIEVEMENT_KEYS).toEqual([
      'texts-1',
      'texts-10',
      'texts-50',
      'texts-100',
      'listens-100',
      'hours-10',
      'hours-100',
      'words-100',
      'words-500',
      'words-1000',
      'streak-7',
      'streak-30',
      'streak-100',
      'cards-1',
      'cards-500',
      'cards-days-30',
    ]);
  });
});

describe('C-05: o dia em que a contagem de concluídos chegou a N', () => {
  const done = (day: string) => ({ from: 'mastering', to: 'done', day });
  const reopen = (day: string) => ({ from: 'done', to: 'practicing', day });

  it('antes, no ponto e depois', () => {
    expect(firstDaysDone([done('2027-01-01')], [2])).toEqual(new Map());
    const changes = [done('2027-01-01'), done('2027-01-02'), done('2027-01-03')];
    expect(firstDaysDone(changes, [2])).toEqual(new Map([[2, '2027-01-02']]));
  });

  it('a queda não tira nem muda o dia', () => {
    const changes = [done('2027-01-01'), done('2027-01-02'), reopen('2027-01-03'), done('2027-01-04')];
    expect(firstDaysDone(changes, [2])).toEqual(new Map([[2, '2027-01-02']]));
  });

  it('conta ao mesmo tempo: reabrir e concluir de novo não soma', () => {
    const changes = [done('2027-01-01'), reopen('2027-01-02'), done('2027-01-03')];
    expect(firstDaysDone(changes, [2])).toEqual(new Map());
  });

  it('mudança entre outras fases não conta', () => {
    expect(firstDaysDone([{ from: 'new', to: 'unraveling', day: '2027-01-01' }], [1])).toEqual(new Map());
  });
});

describe('C-05: o dia em que as conhecidas chegaram a N', () => {
  const event = (wordId: string, to: WordStatus, day: string, op = `${wordId}-${day}-${to}`) => ({
    wordId,
    kind: 'status' as const,
    to,
    baseWordId: null,
    day,
    op,
  });
  const first = (events: Parameters<typeof firstDaysKnown>[0]) => firstDaysKnown(events, '2027-01-31', [2]).get(2);

  it('antes, no ponto, depois e queda', () => {
    expect(first([event('a', 'known', '2027-01-01')])).toBeUndefined();
    expect(
      first([
        event('a', 'known', '2027-01-01'),
        event('b', 'known', '2027-01-02'),
        event('c', 'known', '2027-01-03'),
        event('a', 'new', '2027-01-04'),
        event('b', 'new', '2027-01-04'),
      ]),
    ).toBe('2027-01-02');
  });

  it('no meio de um agrupamento a contagem sobe de passagem e não vale', () => {
    const grouping = [
      event('a', 'known', '2027-01-01', 'um'),
      event('b', 'known', '2027-01-02', 'grupo'),
      { wordId: 'b', kind: 'group' as const, to: 'known' as const, baseWordId: 'a', day: '2027-01-02', op: 'grupo' },
    ];
    expect(first(grouping)).toBeUndefined();
    // Os mesmos eventos em operações separadas chegaram a valer.
    expect(first(grouping.map((item, index) => ({ ...item, op: String(index) })))).toBe('2027-01-02');
  });

  it('operações entrelaçadas só são conferidas quando todas terminaram', () => {
    const events = [
      event('a', 'known', '2027-01-01', 'x'),
      event('b', 'known', '2027-01-01', 'y'),
      { wordId: 'b', kind: 'group' as const, to: 'known' as const, baseWordId: 'a', day: '2027-01-01', op: 'x' },
    ];
    expect(first(events)).toBeUndefined();
  });

  it('lote atrasado que atravessa dias não esconde o que a curva mostrou no fim de cada um', () => {
    // A ordem da curva: o X do lote ficou no dia 20, depois de tudo.
    const events = [
      event('a', 'known', '2027-01-01', 'lote'),
      event('b', 'known', '2027-01-03', 'b'),
      event('c', 'known', '2027-01-03', 'c'),
      event('b', 'learning', '2027-01-05', 'b2'),
      event('c', 'learning', '2027-01-05', 'c2'),
      event('x', 'learning', '2027-01-20', 'x'),
      event('x', 'known', '2027-01-20', 'lote'),
    ];
    expect(firstDaysKnown(events, '2027-01-31', [2, 3])).toEqual(
      new Map([
        [2, '2027-01-03'],
        [3, '2027-01-03'],
      ]),
    );
  });

  it('agrupamento atrasado que atravessa dias vale pelo que o fim de cada dia mostra', () => {
    const events = [
      event('a', 'known', '2027-01-01', 'um'),
      event('b', 'known', '2027-01-02', 'grupo'),
      { wordId: 'b', kind: 'group' as const, to: 'known' as const, baseWordId: 'a', day: '2027-01-04', op: 'grupo' },
    ];
    expect(first(events)).toBe('2027-01-02');
  });

  it('em sequências aleatórias, o marco é o primeiro que a curva mostra no fim de um dia ou entre operações', () => {
    let seed = 7;
    const random = (size: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % size;
    };
    const words = ['a', 'b', 'c', 'd', 'e'];
    const statuses: WordStatus[] = ['known', 'known', 'learning', 'new'];
    const today = '2027-01-09';
    for (let round = 0; round < 500; round += 1) {
      let day = 1;
      const events = Array.from({ length: 1 + random(14) }, () => {
        day += random(3) === 0 ? 1 + random(2) : 0;
        const wordId = words[random(words.length)] ?? 'a';
        const kind = (['status', 'status', 'status', 'group', 'ungroup'] as const)[random(5)] ?? 'status';
        return {
          wordId,
          kind,
          to: statuses[random(statuses.length)] ?? 'known',
          baseWordId: kind === 'group' ? (words[(words.indexOf(wordId) + 1 + random(4)) % words.length] ?? null) : null,
          day: `2027-01-${String(day).padStart(2, '0')}`,
          // Poucas operações, para se entrelaçarem e atravessarem dias.
          op: `op${random(6)}`,
        };
      });
      const shown: [string, number][] = wordsCurve(events, today).map((point) => [point.day, point.known]);
      events.forEach((event, index) => {
        const done = events.slice(0, index + 1);
        const open = events.slice(index + 1).some((later) => done.some((item) => item.op === later.op));
        const shownDay = event.day < today ? event.day : today;
        if (!open) shown.push([shownDay, wordsCurve(done, shownDay).at(-1)?.known ?? 0]);
      });
      const targets = [1, 2, 3, 4];
      const expected = targets.flatMap((target) => {
        const days = shown.filter(([, known]) => known >= target).map(([at]) => at);
        return days.length === 0 ? [] : [[target, days.sort()[0] ?? ''] as const];
      });
      expect(firstDaysKnown(events, today, targets), JSON.stringify(events)).toEqual(new Map(expected));
    }
  });

  it('relógio adiantado entra em hoje', () => {
    expect(first([event('a', 'known', '2027-02-05'), event('b', 'known', '2027-02-06')])).toBe('2027-01-31');
  });
});

describe('C-05: o dia em que a ofensiva chegou a N', () => {
  const day = (number: number, seconds = 1200) => ({ day: `2027-01-${String(number).padStart(2, '0')}`, seconds });
  const goal: GoalHistory = { current: 20, changes: [] };
  const first = (days: { day: string; seconds: number }[], history = goal) =>
    firstStreakDays(days, history, '2027-01-31', [3]).get(3);

  it('antes, no ponto, depois e quebrada', () => {
    expect(first([day(1), day(2)])).toBeUndefined();
    expect(first([day(1), day(2), day(3), day(4), day(8), day(9), day(10)])).toBe('2027-01-03');
  });

  it('buraco ou dia abaixo da meta recomeça a sequência', () => {
    expect(first([day(1), day(2), day(4), day(5)])).toBeUndefined();
    expect(first([day(1), day(2, 1199), day(3), day(4), day(5)])).toBe('2027-01-05');
  });

  it('cada dia vale a meta dele', () => {
    const history = { current: 30, changes: [{ day: '2027-01-03', from: 20, to: 30 }] };
    expect(first([day(1), day(2), day(3)], history)).toBeUndefined();
    expect(first([day(1), day(2), day(3, 1800)], history)).toBe('2027-01-03');
  });
});

describe('D17: o próximo e o último', () => {
  it('o próximo é o mais perto em proporção, fora os ganhos; empate pela ordem', () => {
    const progress = { ...ZERO, words: 90, streak: 6, answers: 1 };
    expect(nextAchievement([earned('cards-1')], progress)?.key).toBe('words-100');
    expect(nextAchievement([earned('cards-1'), earned('words-100')], progress)?.key).toBe('streak-7');
    expect(nextAchievement([], ZERO)?.key).toBe('texts-1');
    // Número que caiu depois de passar do ponto, ainda não ganho, fica em 100%: o primeiro da ordem.
    expect(nextAchievement([], { ...ZERO, words: 2000 })?.key).toBe('words-100');
  });

  it('com os 16 não há próximo', () => {
    const all = ACHIEVEMENT_KEYS.map((key) => earned(key));
    expect(nextAchievement(all, ZERO)).toBeNull();
  });

  it('o último é o de dia mais recente; empate pela ordem', () => {
    expect(lastAchievement([])).toBeNull();
    const list = [earned('texts-1', '2027-01-01'), earned('cards-1', '2027-01-03'), earned('words-100', '2027-01-03')];
    expect(lastAchievement(list)?.key).toBe('words-100');
    expect(lastAchievement([...list].reverse())?.key).toBe('words-100');
  });
});
