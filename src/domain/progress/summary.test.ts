import { describe, expect, it } from 'vitest';
import type { DayStats, ProgressData } from './contract';
import { addDays } from './days';
import { summarize } from './summary';
import { rankTopTexts, type TopCandidate } from './top';

// Quarta-feira.
const TODAY = '2027-03-24';
const day = (date: string, values: Partial<DayStats> = {}): DayStats => ({
  day: date,
  seconds: 0,
  listens: 0,
  audioMs: 0,
  answers: 0,
  firsts: 0,
  correct: 0,
  ...values,
});

const data = (patch: Partial<ProgressData> = {}): ProgressData => ({
  status: 'ok',
  today: TODAY,
  tag: null,
  tags: [],
  hasActivity: true,
  goal: { current: 20, changes: [{ day: '2027-03-22', from: 10, to: 20 }] },
  days: [],
  top: { '7d': [], '30d': [], '90d': [], tudo: [] },
  words: { now: 0, percent: null, series: [] },
  texts: { new: 0, unraveling: 0, practicing: 0, mastering: 0, done: 0 },
  cards: { total: 0, mature: 0 },
  ...patch,
});

describe('C-01: números do período', () => {
  const days = [
    day('2027-03-17', { seconds: 6000, listens: 9, audioMs: 9000, answers: 9, firsts: 9, correct: 0 }),
    day('2027-03-20', { seconds: 90, listens: 1, audioMs: 1000, answers: 3, firsts: 2, correct: 1 }),
    day('2027-03-24', { seconds: 90, listens: 2, audioMs: 2000, answers: 4, firsts: 1, correct: 1 }),
    day('2027-03-25', { seconds: 600 }),
  ];

  it('soma só o período, e os segundos antes dos minutos', () => {
    const { totals, cards } = summarize(data({ days, cards: { total: 8, mature: 3 } }), '7d', null);
    expect(totals).toMatchObject({ seconds: 180, minutes: 3, listens: 3, audioMs: 3000 });
    expect(cards).toMatchObject({ answers: 7, retention: 67, total: 8, mature: 3 });
  });

  it('a média divide pelos dias desde o primeiro com estudo, e não por dias anteriores a ele (D4)', () => {
    const one = [day('2027-03-23', { seconds: 1200 })];
    expect(summarize(data({ days: one }), '30d', null).totals.averageMinutes).toBe(10);
    // O primeiro estudo é anterior ao período: divide pelo período inteiro.
    expect(summarize(data({ days }), '7d', null).totals.averageMinutes).toBe(0);
    const old = [day('2027-01-01', { seconds: 60 }), day('2027-03-23', { seconds: 4200 })];
    expect(summarize(data({ days: old }), '7d', null).totals.averageMinutes).toBe(10);
  });

  it('em dia há uma coluna por dia, com a meta que mudou e o cinza de quem não bateu', () => {
    const series = [day('2027-03-21', { seconds: 600 }), day('2027-03-22', { seconds: 600 })];
    const { time } = summarize(data({ days: series }), '7d', null);
    expect(time.grouping).toBe('day');
    expect(time.columns.map((column) => column.start)).toEqual(
      Array.from({ length: 7 }, (_, index) => addDays('2027-03-18', index)),
    );
    expect(time.columns[3]).toMatchObject({ goalMinutes: 10, met: true });
    expect(time.columns[4]).toMatchObject({ goalMinutes: 20, met: false });
  });

  it('em semana corta a primeira e a última pelo período, sem linha nem cinza (D9)', () => {
    const { time } = summarize(data({ days }), '90d', null);
    expect(time.grouping).toBe('week');
    expect(time.columns[0]).toEqual({
      start: '2026-12-25',
      end: '2026-12-27',
      seconds: 0,
      goalMinutes: null,
      met: null,
    });
    expect(time.columns.at(-1)).toMatchObject({ start: '2027-03-22', end: TODAY, seconds: 90 });
    expect(time.columns.at(-2)).toMatchObject({ start: '2027-03-15', seconds: 6090 });
    expect(summarize(data({ days }), '30d', 'week').time.grouping).toBe('week');
    expect(summarize(data({ days }), '90d', 'day').time.columns).toHaveLength(90);
  });

  it('"Tudo" começa no primeiro dia com atividade, em semana até 53 e em mês depois disso', () => {
    const from = (first: string) => summarize(data({ days: [day(first, { listens: 1 })] }), 'tudo', 'day');
    // 53 semanas contando a de hoje.
    expect(from('2026-03-23').time.grouping).toBe('week');
    expect(from('2026-03-23').time.columns).toHaveLength(53);
    const months = from('2026-03-22');
    expect(months.time.grouping).toBe('month');
    expect(months.time.columns[0]).toMatchObject({ start: '2026-03-22', end: '2026-03-31' });
    expect(months.time.columns).toHaveLength(13);
    expect(months.cards.grouping).toBe('month');
    expect(summarize(data(), 'tudo', null).start).toBe(TODAY);
  });

  it('os cards agrupam pelo período, sem seguir a escolha do gráfico de tempo (D13)', () => {
    expect(summarize(data(), '30d', 'week').cards.grouping).toBe('day');
    expect(summarize(data(), '90d', 'day').cards.grouping).toBe('week');
  });

  it('o mapa vai da segunda de 12 semanas atrás até hoje, com os cinco tons (D6)', () => {
    const minutes = [0, 6.66, 13.33, 19.98, 20];
    const series = minutes.map((value, index) =>
      day(addDays('2027-03-22', index - 4), { seconds: Math.round(value * 60) }),
    );
    const { heat } = summarize(data({ days: series, goal: { current: 20, changes: [] } }), '7d', null);
    expect(heat.days[0]?.day).toBe('2026-12-28');
    expect(heat.days.at(-1)?.day).toBe(TODAY);
    expect(
      heat.days.filter((item) => item.day >= '2027-03-18' && item.day <= '2027-03-22').map((i) => i.level),
    ).toEqual([0, 1, 2, 3, 4]);
    // O período escolhido não corta o mapa.
    expect([heat.studiedDays, heat.metDays]).toEqual([4, 1]);
    const thirds = summarize(
      data({
        days: [day('2027-03-23', { seconds: 400 }), day(TODAY, { seconds: 401 })],
        goal: { current: 20, changes: [] },
      }),
      '7d',
      null,
    ).heat.days;
    expect(thirds.slice(-2).map((item) => item.level)).toEqual([1, 2]);
  });

  it('com tag não há linha, dias com meta nem ofensiva, e o tom continua (D16)', () => {
    const series = [day(TODAY, { seconds: 1200 })];
    const result = summarize(data({ tag: 'viagem', days: series }), '7d', null);
    expect(result.streak).toBeNull();
    expect(result.time.columns.every((column) => column.goalMinutes === null && column.met === null)).toBe(true);
    expect(result.heat.metDays).toBeNull();
    expect(result.heat.studiedDays).toBe(1);
    expect(result.heat.days.at(-1)).toMatchObject({ level: 4, met: false });
    expect(summarize(data({ days: series }), '7d', null).streak).toEqual({ current: 1, longest: 1 });
  });

  it('textos: concluídos e total da situação de hoje (D10)', () => {
    const texts = { new: 3, unraveling: 1, practicing: 1, mastering: 2, done: 5 };
    expect(summarize(data({ texts }), '7d', null).totals).toMatchObject({ completedTexts: 5, totalTexts: 12 });
  });
});

describe('D11 e D12: palavras', () => {
  const series = [
    { day: '2027-03-10', known: 4 },
    { day: '2027-03-20', known: 9 },
  ];
  const words = { now: 7, percent: 50, series };

  it('"+N" compara com o fim da véspera do período e pode ser negativo', () => {
    const result = summarize(data({ words: { ...words, now: 7 } }), '7d', null).words;
    expect(result.change).toBe(3);
    expect(result.startsAtHistory).toBe(false);
    expect(result.series).toHaveLength(7);
    expect(result.series.map((point) => point.known)).toEqual([4, 4, 9, 9, 9, 9, 9]);
    expect(summarize(data({ words: { ...words, now: 2 } }), '7d', null).words.change).toBe(-2);
  });

  it('com o período antes do histórico, a curva começa nele', () => {
    const result = summarize(data({ words }), '30d', null).words;
    expect(result).toMatchObject({ change: 7, startsAtHistory: true, historyStart: '2027-03-10' });
    expect(result.series[0]).toEqual({ day: '2027-03-10', known: 4 });
    expect(result.series).toHaveLength(15);
  });

  it('em "Tudo" não há "+N", e sem histórico não há curva', () => {
    expect(summarize(data({ words }), 'tudo', null).words).toMatchObject({ change: null, historyStart: '2027-03-10' });
    expect(summarize(data({ words }), 'tudo', null).words.series).toHaveLength(15);
    expect(summarize(data(), '30d', null).words).toMatchObject({ change: 0, historyStart: null, series: [] });
  });
});

describe('D14: textos mais ouvidos', () => {
  const row = (number: number, listens: number, at: string): TopCandidate => ({
    textId: `t${number}`,
    number,
    title: `Texto ${number}`,
    phase: 'done',
    listens,
    lastListenedAt: at,
  });

  it('ordena por escutas, desempata pelo mais recente e corta em sete', () => {
    const rows = [
      row(1, 2, '2027-03-01T10:00:00Z'),
      row(2, 5, '2027-03-01T10:00:00Z'),
      row(3, 2, '2027-03-02T10:00:00Z'),
      row(4, 0, '2027-03-09T10:00:00Z'),
      ...[5, 6, 7, 8, 9].map((number) => row(number, 1, '2027-03-01T10:00:00Z')),
    ];
    const ranked = rankTopTexts(rows);
    expect(ranked.map((item) => item.number)).toEqual([2, 3, 1, 5, 6, 7, 8]);
    expect(ranked[0]).not.toHaveProperty('lastListenedAt');
  });

  it('o resumo mostra a lista do período escolhido', () => {
    const [first] = rankTopTexts([row(1, 1, '2027-03-01T10:00:00Z')]);
    const top = { '7d': [], '30d': first ? [first] : [], '90d': [], tudo: [] };
    expect(summarize(data({ top }), '30d', null).top).toEqual(top['30d']);
    expect(summarize(data({ top }), '7d', null).top).toEqual([]);
  });
});
