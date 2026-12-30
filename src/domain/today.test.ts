import { describe, expect, it } from 'vitest';
import { criterionKey, ouvirSearchParams } from './playlist';
import type { IncompleteReason } from './text-list';
import type { Phase } from './texts';
import type { Timezone } from './timezones';
import {
  dayWindow,
  formatTodayHeading,
  goalPanel,
  goalProgress,
  isAtRisk,
  minutesFromSeconds,
  modeOf,
  OTHERS_LIMIT,
  pickToday,
  REVIEW_CRITERION,
  reviewOrigin,
} from './today';

const HOUR = 3_600_000;
const iso = (value: string) => Date.parse(value);

describe('C-01: janela do dia no fuso', () => {
  const cases: [Timezone, number][] = [
    ['America/Noronha', -2],
    ['America/Recife', -3],
    ['America/Manaus', -4],
    ['America/Rio_Branco', -5],
  ];

  it.each(cases)('%s: o dia começa à meia-noite local e dura 24 h', (zone, offset) => {
    const window = dayWindow(iso('2026-12-09T15:00:00.000Z'), zone);
    expect(window.day).toBe('2026-12-09');
    expect(window.startMs).toBe(iso('2026-12-09T00:00:00.000Z') - offset * HOUR);
    expect(window.endMs).toBe(window.startMs + 24 * HOUR);
  });

  it.each(cases)('%s: 23h59 e 00h00 locais caem em dias vizinhos e o fim é exclusivo', (zone, offset) => {
    const midnight = iso('2026-12-10T00:00:00.000Z') - offset * HOUR;
    const before = dayWindow(midnight - 60_000, zone);
    const after = dayWindow(midnight, zone);
    expect(before.day).toBe('2026-12-09');
    expect(after.day).toBe('2026-12-10');
    expect(before.endMs).toBe(midnight);
    expect(after.startMs).toBe(midnight);
  });

  it('o dia local pode ser outro que o de UTC', () => {
    // 01h UTC de 10/12 ainda é 9/12 em Recife.
    expect(dayWindow(iso('2026-12-10T01:00:00.000Z'), 'America/Recife').day).toBe('2026-12-09');
  });

  it('horário de verão: a meia-noite local usa o deslocamento de antes da troca, não o da meia-noite UTC', () => {
    // Auckland adianta 1 h às 14h UTC de 26/09/2026. Em 27/09 a meia-noite UTC já é verão (+13), mas a meia-noite
    // local ainda é inverno (+12): sem recalcular o deslocamento, o início sairia 1 h antes.
    const zone = 'Pacific/Auckland' as Timezone;
    const day27 = dayWindow(iso('2026-09-27T01:00:00.000Z'), zone);
    expect(day27.day).toBe('2026-09-27');
    expect(day27.startMs).toBe(iso('2026-09-26T12:00:00.000Z'));
    expect(day27.endMs).toBe(iso('2026-09-27T11:00:00.000Z'));
    expect(day27.endMs - day27.startMs).toBe(23 * HOUR);
  });

  it('vira o mês e o ano', () => {
    const window = dayWindow(iso('2026-12-31T20:00:00.000Z'), 'America/Recife');
    expect(window.day).toBe('2026-12-31');
    expect(window.endMs).toBe(iso('2027-01-01T03:00:00.000Z'));
  });
});

describe('C-01: minutos e meta', () => {
  it('piso sobre o total, nunca por sessão', () => {
    expect(minutesFromSeconds(59)).toBe(0);
    expect(minutesFromSeconds(60)).toBe(1);
    expect(minutesFromSeconds(40 + 40)).toBe(1);
    expect(minutesFromSeconds(0)).toBe(0);
    expect(minutesFromSeconds(14 * 60 + 59)).toBe(14);
  });

  it('meta batida na conta exata, acima e abaixo', () => {
    expect(goalProgress(14, 20)).toEqual({ minutes: 14, goal: 20, remaining: 6, done: false, percent: 70 });
    expect(goalProgress(20, 20)).toEqual({ minutes: 20, goal: 20, remaining: 0, done: true, percent: 100 });
    expect(goalProgress(35, 20)).toEqual({ minutes: 35, goal: 20, remaining: 0, done: true, percent: 100 });
    expect(goalProgress(0, 20)).toMatchObject({ remaining: 20, done: false, percent: 0 });
  });

  it('meta zero (nada a cumprir) vale como cumprida, sem dividir por zero', () => {
    expect(goalProgress(0, 0)).toEqual({ minutes: 0, goal: 0, remaining: 0, done: true, percent: 100 });
  });

  it('um minuto antes da meta não conta como batida', () => {
    expect(goalProgress(19, 20)).toMatchObject({ done: false, remaining: 1, percent: 95 });
  });
});

describe('C-08: data no topo', () => {
  it('"Quarta · 9 de dezembro" no fuso de Ajustes', () => {
    expect(formatTodayHeading('2026-12-09T15:00:00.000Z', 'America/Recife')).toBe('Quarta · 9 de dezembro');
  });

  it('o fuso decide o dia perto da meia-noite', () => {
    const instant = '2026-12-10T02:30:00.000Z';
    expect(formatTodayHeading(instant, 'America/Recife')).toBe('Quarta · 9 de dezembro');
    expect(formatTodayHeading(instant, 'America/Noronha')).toBe('Quinta · 10 de dezembro');
  });

  it('sábado e domingo não levam "-feira"', () => {
    expect(formatTodayHeading('2026-12-12T15:00:00.000Z', 'America/Recife')).toBe('Sábado · 12 de dezembro');
    expect(formatTodayHeading('2026-12-13T15:00:00.000Z', 'America/Recife')).toBe('Domingo · 13 de dezembro');
  });
});

type Candidate = {
  id: string;
  number: number;
  title: string;
  phase: Phase;
  archived: boolean;
  createdAt: string;
  lastStudiedAt: string | null;
  incompleteReason: IncompleteReason | null;
};
const candidate = (number: number, overrides: Partial<Candidate> = {}): Candidate => ({
  id: `texto-${number}`,
  number,
  title: `Texto ${number}`,
  phase: 'unraveling',
  archived: false,
  createdAt: `2026-01-${String(number).padStart(2, '0')}T00:00:00.000Z`,
  lastStudiedAt: null,
  incompleteReason: null,
  ...overrides,
});
const studied = (day: number) => `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`;
const numbers = (items: { number: number }[]) => items.map((item) => item.number);

describe('C-02, C-03 e C-04: escolha do destaque e dos outros', () => {
  it('o destaque é o estudado mais recente (só sessão conta) e os outros seguem a mesma ordem', () => {
    const pick = pickToday([
      candidate(1, { lastStudiedAt: studied(1) }),
      candidate(2, { lastStudiedAt: studied(3), phase: 'practicing' }),
      candidate(3, { lastStudiedAt: studied(2) }),
    ]);
    expect(pick.focus?.kind).toBe('continue');
    expect(pick.focus?.text.number).toBe(2);
    expect(numbers(pick.others)).toEqual([3, 1]);
  });

  it('arquivado e concluído ficam fora do destaque e dos outros', () => {
    const pick = pickToday([
      candidate(1, { lastStudiedAt: studied(9), archived: true }),
      candidate(2, { lastStudiedAt: studied(8), phase: 'done' }),
      candidate(3, { lastStudiedAt: studied(1) }),
      candidate(4, { lastStudiedAt: studied(2), phase: 'done', archived: true }),
    ]);
    expect(pick.focus?.text.number).toBe(3);
    expect(pick.others).toEqual([]);
  });

  it('outros: no máximo 4, sem repetir o destaque e só com estudo', () => {
    const list = Array.from({ length: 7 }, (_, i) => candidate(i + 1, { lastStudiedAt: studied(i + 1) }));
    list.push(candidate(8));
    const pick = pickToday(list);
    expect(OTHERS_LIMIT).toBe(4);
    expect(pick.focus?.text.number).toBe(7);
    expect(numbers(pick.others)).toEqual([6, 5, 4, 3]);
  });

  it('outros: textos ainda sem estudo não entram, mesmo sobrando vaga', () => {
    const pick = pickToday([
      candidate(1, { lastStudiedAt: studied(1) }),
      candidate(2, { lastStudiedAt: studied(2) }),
      candidate(3),
      candidate(4),
    ]);
    expect(pick.focus?.text.number).toBe(2);
    expect(numbers(pick.others)).toEqual([1]);
  });

  it('empate no estudo cai na ordem de Recentes (cadastro mais novo)', () => {
    const pick = pickToday([candidate(1, { lastStudiedAt: studied(5) }), candidate(2, { lastStudiedAt: studied(5) })]);
    expect(pick.focus?.text.number).toBe(2);
    expect(numbers(pick.others)).toEqual([1]);
  });

  it('sem estudo nenhum: "start" com o texto não arquivado mais recente e sem outros', () => {
    const pick = pickToday([candidate(1), candidate(2), candidate(3, { archived: true })]);
    expect(pick.focus?.kind).toBe('start');
    expect(pick.focus?.text.number).toBe(2);
    expect(pick.others).toEqual([]);
  });

  it('só concluídos ou arquivados: sem destaque e sem outros', () => {
    expect(pickToday([candidate(1, { phase: 'done' }), candidate(2, { archived: true })])).toEqual({
      focus: null,
      others: [],
      fresh: null,
    });
    expect(pickToday([])).toEqual({ focus: null, others: [], fresh: null });
  });

  it('não muda a lista recebida', () => {
    const list = [candidate(1), candidate(2, { lastStudiedAt: studied(2) })];
    const copy = [...list];
    pickToday(list);
    expect(list).toEqual(copy);
  });
});

describe('4.1 C-05: o texto novo da seção "Começar"', () => {
  const old = candidate(1, { lastStudiedAt: studied(5) });

  it('o cadastrado por último sem estudo, fora arquivado, concluído e sem frases', () => {
    const pick = pickToday([
      old,
      candidate(2),
      candidate(3),
      candidate(4, { archived: true }),
      candidate(5, { phase: 'done' }),
      candidate(6, { incompleteReason: 'sentences' }),
      candidate(7, { lastStudiedAt: studied(1) }),
    ]);
    expect(pick.fresh?.number).toBe(3);
    expect(pick.focus?.text.number).toBe(1);
  });

  it('falta de áudio ou de marcação não tira o texto', () => {
    expect(pickToday([old, candidate(2, { incompleteReason: 'audio' })]).fresh?.number).toBe(2);
    expect(pickToday([old, candidate(2, { incompleteReason: 'marking' })]).fresh?.number).toBe(2);
  });

  it('sem nenhum estudado, o destaque é "Começar" no mais novo com frases, sem repetir na seção', () => {
    const pick = pickToday([candidate(1), candidate(2), candidate(3, { incompleteReason: 'sentences' })]);
    expect(pick).toMatchObject({ focus: { kind: 'start', text: { number: 2 } }, fresh: null });
  });

  it('só textos sem frases: o destaque continua sendo o mais novo', () => {
    const list = [1, 2].map((number) => candidate(number, { incompleteReason: 'sentences' }));
    expect(pickToday(list).focus?.text.number).toBe(2);
    expect(pickToday(list).fresh).toBeNull();
  });
});

describe('C-05: revisão e modo da fase', () => {
  it('a revisão é a fase Concluído e o origin é a chave do critério', () => {
    expect(REVIEW_CRITERION).toMatchObject({ mode: 'phase', phases: ['done'] });
    expect(reviewOrigin()).toBe(criterionKey(REVIEW_CRITERION));
    expect(reviewOrigin()).toBe('phase:done');
  });

  it('a URL que o cartão abre em Ouvir traz só as fases do critério', () => {
    expect(ouvirSearchParams({ criterion: REVIEW_CRITERION, shuffle: true, repeat: false, order: 'number' })).toEqual({
      fases: 'concluido',
    });
  });

  it('o modo da fase', () => {
    expect(modeOf('new')).toBe('unravel');
    expect(modeOf('unraveling')).toBe('unravel');
    expect(modeOf('practicing')).toBe('practice');
    expect(modeOf('mastering')).toBe('dominate');
  });
});

const at = (day: string, minutes: number) => ({ day, seconds: minutes * 60 });
const GOAL = { current: 20, changes: [] };
// 9/12/2026 é uma quarta.
const TODAY = '2026-12-09';

describe('3.2 C-01: card da meta', () => {
  it('conta sem estudo: zeros, 30 dias até hoje e a semana de segunda a domingo', () => {
    const panel = goalPanel([], GOAL, TODAY);
    expect(panel).toMatchObject({ today: TODAY, minutes: 0, goalMinutes: 20, streak: { current: 0, longest: 0 } });
    expect(panel.wave).toHaveLength(30);
    expect(panel.wave[0]).toEqual({ day: '2026-11-10', minutes: 0, goalMinutes: 20, met: false });
    expect(panel.wave[29]?.day).toBe(TODAY);
    expect(panel.week.map((item) => [item.day, item.when])).toEqual([
      ['2026-12-07', 'past'],
      ['2026-12-08', 'past'],
      ['2026-12-09', 'today'],
      ['2026-12-10', 'future'],
      ['2026-12-11', 'future'],
      ['2026-12-12', 'future'],
      ['2026-12-13', 'future'],
    ]);
  });

  it('hoje por bater não quebra a ofensiva; o recorde guarda a maior; bater hoje soma', () => {
    const before = [at('2026-11-01', 20), at('2026-11-02', 20), at('2026-11-03', 20), at('2026-12-07', 25)];
    const pending = goalPanel([...before, at('2026-12-08', 20), at(TODAY, 19)], GOAL, TODAY);
    expect(pending.streak).toEqual({ current: 2, longest: 3 });
    expect(pending.minutes).toBe(19);
    expect(pending.week.map((item) => item.met)).toEqual([true, true, false, false, false, false, false]);
    const done = goalPanel([...before, at('2026-12-08', 20), at(TODAY, 20)], GOAL, TODAY);
    expect(done.streak).toEqual({ current: 3, longest: 3 });
    expect(done.wave[29]).toEqual({ day: TODAY, minutes: 20, goalMinutes: 20, met: true });
  });

  it('cada dia vale a meta que tinha no fim dele', () => {
    const history = { current: 10, changes: [{ day: '2026-12-08', from: 30, to: 10 }] };
    const panel = goalPanel([at('2026-12-07', 15), at('2026-12-08', 15), at(TODAY, 15)], history, TODAY);
    expect(panel.wave.slice(-3).map((item) => [item.goalMinutes, item.met])).toEqual([
      [30, false],
      [10, true],
      [10, true],
    ]);
    expect(panel.goalMinutes).toBe(10);
    expect(panel.streak.current).toBe(2);
  });
});

describe('3.2 C-04: ofensiva em risco', () => {
  const risk = { today: TODAY, timezone: 'America/Manaus' as const, current: 2, done: false };
  // Manaus é UTC-4: 19h59 e 20h de 9/12.
  const before = iso('2026-12-09T23:59:59Z');
  const eight = iso('2026-12-10T00:00:00Z');

  it('começa às 20h no fuso de Ajustes', () => {
    expect(isAtRisk({ ...risk, nowMs: before })).toBe(false);
    expect(isAtRisk({ ...risk, nowMs: eight })).toBe(true);
    // O mesmo instante em Noronha (UTC-2) já é 22h; em Rio Branco (UTC-5), 19h.
    expect(isAtRisk({ ...risk, timezone: 'America/Noronha', nowMs: before })).toBe(true);
    expect(isAtRisk({ ...risk, timezone: 'America/Rio_Branco', nowMs: eight })).toBe(false);
  });

  it('pede ofensiva de 2 dias e meta por bater', () => {
    expect(isAtRisk({ ...risk, nowMs: eight, current: 1 })).toBe(false);
    expect(isAtRisk({ ...risk, nowMs: eight, done: true })).toBe(false);
  });

  it('virado o dia da leitura, não avisa', () => {
    expect(isAtRisk({ ...risk, nowMs: eight + 24 * HOUR })).toBe(false);
  });
});
