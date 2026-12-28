import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { summarize } from '@/domain/progress/summary';
import type { Phase } from '@/domain/texts';
import type { Timezone } from '@/domain/timezones';
import { goalPanel } from '@/domain/today';
import { newId } from '@/shared/lib/id';
import { uploadAudio } from '../audio/audio.fixtures';
import { dailyGoalChange, listen, sentence, studySession, textTable, user, userSettings } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { readProgress } from '../progress/progress';
import { createMemoryStorage, type MemoryStorage } from '../storage/memory-storage';
import { saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { readToday } from './today';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

// 9h de 10/12 em Recife (UTC-3).
const NOW = new Date('2026-12-10T12:00:00.000Z');
const MODES = ['unravel', 'practice', 'master', 'playlist'] as const;

describe('C-01 a C-05: leitura da Hoje (banco)', () => {
  const getDb = useTestDb();
  let storage: MemoryStorage;
  let me: string;
  let other: string;
  beforeEach(async () => {
    storage = createMemoryStorage(() => new Date('2026-12-10T08:00:00Z'));
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function createText(
    userId: string,
    title: string,
    options: { phase?: Phase; audio?: boolean; archived?: boolean } = {},
  ) {
    const result = await saveText(getDb(), userId, draft({ title }), storage);
    if (result.status !== 'saved') throw new Error('salvar falhou');
    const text = { id: result.text.id, number: result.text.number, variantId: result.text.variants[0]?.id ?? '' };
    if (options.audio) await uploadAudio(getDb(), storage, userId, text.variantId);
    const patch = {
      ...(options.phase ? { phase: options.phase } : {}),
      ...(options.archived ? { archivedAt: new Date('2026-12-01T00:00:00Z') } : {}),
    };
    if (Object.keys(patch).length > 0) await getDb().update(textTable).set(patch).where(eq(textTable.id, text.id));
    return text;
  }
  const session = (
    textId: string,
    startedAt: string,
    seconds: number,
    options: { userId?: string; mode?: (typeof MODES)[number] } = {},
  ) =>
    getDb()
      .insert(studySession)
      .values({
        id: newId(),
        userId: options.userId ?? me,
        textId,
        mode: options.mode ?? 'unravel',
        startedAt: new Date(startedAt),
        endedAt: new Date(Date.parse(startedAt) + seconds * 1000),
        activeSeconds: seconds,
      });
  const settings = (values: { dailyGoalMinutes?: number; timezone?: Timezone; defaultPlaybackRate?: number }) =>
    getDb()
      .insert(userSettings)
      .values({ userId: me, ...values })
      .onConflictDoUpdate({ target: userSettings.userId, set: values });
  const read = (now = NOW, userId = me) => readToday(getDb(), userId, now);

  describe('C-01: minutos do dia no fuso e meta', () => {
    it('2.1b C-07: a sessão de cards, sem texto, soma no dia', async () => {
      const text = await createText(me, 'Um');
      await session(text.id, '2026-12-10T10:00:00Z', 90);
      await getDb()
        .insert(studySession)
        .values({
          id: newId(),
          userId: me,
          textId: null,
          mode: 'cards',
          startedAt: new Date('2026-12-10T11:00:00Z'),
          endedAt: new Date('2026-12-10T11:00:30Z'),
          activeSeconds: 30,
        });
      expect((await read()).minutes).toBe(2);
    });

    it('conta sem nada: zero minutos, meta 20, Recife e nenhum texto', async () => {
      expect(await read()).toEqual({
        status: 'ok',
        nowIso: NOW.toISOString(),
        timezone: 'America/Recife',
        ...goalPanel([], { current: 20, changes: [] }, '2026-12-10'),
        hasTexts: false,
        cards: null,
        fresh: null,
        focus: null,
        others: [],
        review: null,
      });
    });

    it('soma as sessões de todos os modos, inclusive playlist', async () => {
      const text = await createText(me, 'A');
      await getDb()
        .insert(studySession)
        .values(
          MODES.map((mode, index) => ({
            id: newId(),
            userId: me,
            textId: text.id,
            mode,
            startedAt: new Date(`2026-12-10T0${index + 4}:00:00.000Z`),
            endedAt: new Date(`2026-12-10T0${index + 4}:30:00.000Z`),
            activeSeconds: 60 * (index + 1),
          })),
        );
      expect((await read()).minutes).toBe(10);
    });

    it('o piso vale sobre o total do dia, não por sessão', async () => {
      const text = await createText(me, 'A');
      await session(text.id, '2026-12-10T05:00:00.000Z', 40);
      await session(text.id, '2026-12-10T06:00:00.000Z', 40);
      expect((await read()).minutes).toBe(1);
      await getDb().delete(studySession);
      await session(text.id, '2026-12-10T05:00:00.000Z', 59);
      expect((await read()).minutes).toBe(0);
    });

    it('23h59 de ontem no fuso fica fora; 00h00 de hoje entra, mesmo sendo o mesmo dia em UTC', async () => {
      const text = await createText(me, 'A');
      // 23h59 de 9/12 e 00h00 de 10/12 em Recife (UTC-3).
      await session(text.id, '2026-12-10T02:59:00.000Z', 600);
      await session(text.id, '2026-12-10T03:00:00.000Z', 120);
      expect((await read()).minutes).toBe(2);
    });

    it('sessão de hoje no fuso que em UTC já é amanhã conta; a datada depois de hoje entra em hoje (3.2, D1)', async () => {
      const text = await createText(me, 'A');
      await session(text.id, '2026-12-11T01:00:00.000Z', 180);
      await session(text.id, '2026-12-11T03:00:00.000Z', 600);
      // Relógio adiantado: como no Progresso, soma no dia de hoje; no dia seguinte ela volta ao dia dela.
      expect((await read(new Date('2026-12-11T01:30:00.000Z'))).minutes).toBe(13);
      expect((await read(new Date('2026-12-11T12:00:00.000Z'))).minutes).toBe(10);
    });

    it('sessão que cruza a meia-noite conta inteira no dia em que começou', async () => {
      const text = await createText(me, 'A');
      // Começa às 23h50 de 9/12 (Recife) e dura 30 min.
      await session(text.id, '2026-12-10T02:50:00.000Z', 30 * 60);
      expect((await read(new Date('2026-12-10T02:55:00.000Z'))).minutes).toBe(30);
      expect((await read(new Date('2026-12-10T03:30:00.000Z'))).minutes).toBe(0);
    });

    it('a sessão de outra conta não entra', async () => {
      const theirs = await createText(other, 'B');
      await session(theirs.id, '2026-12-10T05:00:00.000Z', 600, { userId: other });
      expect((await read()).minutes).toBe(0);
      expect((await read(NOW, other)).minutes).toBe(10);
    });

    it('lê meta e fuso de Ajustes; mudar o fuso muda a janela na leitura seguinte', async () => {
      const text = await createText(me, 'A');
      // 22h30 de 9/12 em Manaus (UTC-4) é 23h30 em Recife: dias diferentes depois da meia-noite de Recife.
      await session(text.id, '2026-12-10T02:30:00.000Z', 300);
      await settings({ dailyGoalMinutes: 45, timezone: 'America/Recife' });
      const recife = await read(new Date('2026-12-10T12:00:00.000Z'));
      expect(recife).toMatchObject({ goalMinutes: 45, timezone: 'America/Recife', minutes: 0 });
      await settings({ timezone: 'America/Noronha' });
      // Em Noronha (UTC-2), 02h30 UTC é 00h30 de 10/12: hoje.
      expect(await read(new Date('2026-12-10T12:00:00.000Z'))).toMatchObject({
        timezone: 'America/Noronha',
        minutes: 5,
      });
    });
  });

  describe('C-02, C-03 e C-04: destaque e outros', () => {
    it('o estudado mais recente (sessão ou escuta) é o destaque, com fase, escutas, frases e duração', async () => {
      const older = await createText(me, 'Antigo', { audio: true });
      const recent = await createText(me, 'Recente', { phase: 'practicing', audio: true });
      await session(older.id, '2026-12-08T10:00:00.000Z', 60);
      await session(recent.id, '2026-12-09T10:00:00.000Z', 60, { mode: 'practice' });
      await getDb()
        .insert(listen)
        .values({
          id: newId(),
          userId: me,
          textId: recent.id,
          phase: 'practicing',
          source: 'study',
          listenedAt: new Date('2026-12-09T11:00:00.000Z'),
        });
      const today = await read();
      expect(today.hasTexts).toBe(true);
      expect(today.focus).toEqual({
        kind: 'continue',
        text: {
          textId: recent.id,
          number: recent.number,
          title: 'Recente',
          phase: 'practicing',
          listens: 1,
          sentenceCount: 3,
          durationMs: 8300,
        },
      });
      expect(today.others).toEqual([
        { textId: older.id, number: older.number, title: 'Antigo', phase: 'new', listens: 0 },
      ]);
    });

    it('texto sem áudio pronto tem duração nula', async () => {
      const text = await createText(me, 'Sem áudio');
      await session(text.id, '2026-12-09T10:00:00.000Z', 60);
      expect((await read()).focus?.text.durationMs).toBeNull();
    });

    it('arquivado e concluído ficam fora do destaque e dos outros', async () => {
      const done = await createText(me, 'Concluído', { phase: 'done' });
      const archived = await createText(me, 'Arquivado', { archived: true });
      const active = await createText(me, 'Ativo');
      await session(done.id, '2026-12-09T10:00:00.000Z', 60);
      await session(archived.id, '2026-12-09T11:00:00.000Z', 60);
      await session(active.id, '2026-12-01T10:00:00.000Z', 60);
      const today = await read();
      expect(today.focus?.text.textId).toBe(active.id);
      expect(today.others).toEqual([]);
    });

    it('no máximo 4 outros, na mesma ordem, e só os com estudo', async () => {
      const days = [1, 2, 3, 4, 5, 6, 7];
      await days.reduce(async (previous, day) => {
        await previous;
        const text = await createText(me, `T${day}`);
        await session(text.id, `2026-12-0${day}T10:00:00.000Z`, 60);
      }, Promise.resolve());
      await createText(me, 'Sem estudo');
      const today = await read();
      expect(today.focus?.text.title).toBe('T7');
      expect(today.others.map((item) => item.title)).toEqual(['T6', 'T5', 'T4', 'T3']);
    });

    it('sem estudo nenhum: "start" com o não arquivado mais recente e sem outros', async () => {
      await createText(me, 'Velho');
      await createText(me, 'Arquivado', { archived: true });
      const recent = await createText(me, 'Novo');
      const today = await read();
      expect(today.focus).toMatchObject({ kind: 'start', text: { textId: recent.id, listens: 0 } });
      expect(today.others).toEqual([]);
    });

    it('só concluídos ou arquivados: sem destaque, mas há textos', async () => {
      await createText(me, 'Concluído', { phase: 'done' });
      await createText(me, 'Arquivado', { archived: true });
      expect(await read()).toMatchObject({ hasTexts: true, focus: null, others: [] });
    });

    it('4.1 C-05: o texto novo é o cadastrado por último sem estudo, só do usuário, não arquivado e com frases', async () => {
      const studied = await createText(me, 'Estudado', { audio: true });
      await session(studied.id, '2026-12-09T10:00:00.000Z', 60);
      await createText(me, 'Sem estudo antigo');
      const fresh = await createText(me, 'Sem estudo', { phase: 'practicing', audio: true });
      await createText(me, 'Arquivado', { archived: true });
      await createText(me, 'Concluído', { phase: 'done' });
      const empty = await createText(me, 'Sem frases');
      await getDb().delete(sentence).where(eq(sentence.variantId, empty.variantId));
      await createText(other, 'Dele');
      expect((await read()).fresh).toEqual({
        textId: fresh.id,
        number: fresh.number,
        title: 'Sem estudo',
        phase: 'practicing',
        sentenceCount: 3,
        durationMs: 8300,
      });
    });

    it('4.1 C-04: estudado o texto novo, ele vira o destaque e a seção passa ao próximo', async () => {
      const first = await createText(me, 'Primeiro');
      await session(first.id, '2026-12-08T10:00:00.000Z', 60);
      const second = await createText(me, 'Segundo');
      const third = await createText(me, 'Terceiro');
      expect((await read()).fresh?.textId).toBe(third.id);
      await session(third.id, '2026-12-09T10:00:00.000Z', 60);
      const today = await read();
      expect(today.focus?.text.textId).toBe(third.id);
      expect(today.fresh?.textId).toBe(second.id);
    });

    it('só arquivados: não há textos', async () => {
      await createText(me, 'Arquivado', { archived: true });
      expect(await read()).toMatchObject({ hasTexts: false, focus: null });
    });

    it('os textos de outra conta não aparecem', async () => {
      const theirs = await createText(other, 'Dele', { audio: true, phase: 'done' });
      await session(theirs.id, '2026-12-10T05:00:00.000Z', 600, { userId: other });
      expect(await read()).toMatchObject({ hasTexts: false, focus: null, others: [], review: null });
    });
  });

  describe('C-05: itens da revisão', () => {
    it('só concluídos tocáveis (com áudio pronto, não arquivados), por número, com a velocidade padrão', async () => {
      const second = await createText(me, 'B', { phase: 'done', audio: true });
      const first = await createText(me, 'A', { phase: 'done', audio: true });
      await createText(me, 'Sem áudio', { phase: 'done' });
      await createText(me, 'Dominando', { phase: 'mastering', audio: true });
      await createText(me, 'Arquivado', { phase: 'done', audio: true, archived: true });
      await settings({ defaultPlaybackRate: 1.25 });
      const { review } = await read();
      expect(review).toEqual({
        playbackRate: 1.25,
        items: [
          { textId: second.id, number: second.number, variantId: second.variantId, durationMs: 8300 },
          { textId: first.id, number: first.number, variantId: first.variantId, durationMs: 8300 },
        ].sort((a, b) => a.number - b.number),
      });
    });

    it('sem concluídos tocáveis a revisão é nula', async () => {
      await createText(me, 'Dominando', { phase: 'mastering', audio: true });
      await createText(me, 'Concluído sem áudio', { phase: 'done' });
      expect((await read()).review).toBeNull();
    });
  });

  describe('3.2 C-01: ofensiva, onda e semana iguais às do Progresso', () => {
    const goalChange = (from: number, to: number, changedAt: string) =>
      getDb()
        .insert(dailyGoalChange)
        .values({ id: newId(), userId: me, fromMinutes: from, toMinutes: to, changedAt: new Date(changedAt) });

    // O que as duas telas mostram, lido no mesmo instante: a Hoje e as 30 colunas do Progresso.
    async function expectSameAsProgress(now: Date) {
      const today = await read(now);
      const progress = await readProgress(getDb(), me, {}, now);
      const summary = summarize(progress, '30d', null);
      expect(today.today).toBe(progress.today);
      expect(today.streak).toEqual(summary.streak);
      expect(today.minutes).toBe(Math.floor((summary.time.columns.at(-1)?.seconds ?? 0) / 60));
      expect(today.wave.map((item) => [item.day, item.minutes, item.goalMinutes, item.met])).toEqual(
        summary.time.columns.map((item) => [item.start, Math.floor(item.seconds / 60), item.goalMinutes, item.met]),
      );
      const heat = new Map(summary.heat.days.map((item) => [item.day, item.met]));
      expect(today.week.map((item) => item.met)).toEqual(today.week.map((item) => heat.get(item.day) ?? false));
      return today;
    }

    it.each([
      ['America/Noronha', 2],
      ['America/Recife', 3],
      ['America/Manaus', 4],
      ['America/Rio_Branco', 5],
    ] as const)('%s: na virada do dia, com meta que mudou e sessão atrasada', async (timezone, offset) => {
      const text = await createText(me, 'A');
      await settings({ timezone, dailyGoalMinutes: 10 });
      // Meia-noite local de 10/12; a meta era 20 até o dia 8.
      const midnight = Date.parse('2026-12-10T00:00:00Z') + offset * 3_600_000;
      await goalChange(20, 10, '2026-12-08T12:00:00Z');
      const studyOn = (days: number, minutes: number) =>
        session(text.id, new Date(midnight - days * 86_400_000 + 12 * 3_600_000).toISOString(), minutes * 60);
      await studyOn(3, 15);
      await studyOn(2, 15);
      await studyOn(1, 15);
      // Um segundo antes e no instante da virada.
      await session(text.id, new Date(midnight - 1000).toISOString(), 60);
      await session(text.id, new Date(midnight).toISOString(), 600);
      const eve = await expectSameAsProgress(new Date(midnight - 1000));
      expect(eve.streak).toEqual({ current: 2, longest: 2 });
      const next = await expectSameAsProgress(new Date(midnight + 60_000));
      expect(next).toMatchObject({ today: '2026-12-10', minutes: 10, streak: { current: 3, longest: 3 } });
      // A sessão atrasada fecha o dia 7, que não batia a meta de 20: a ofensiva refaz.
      await studyOn(3, 5);
      expect((await expectSameAsProgress(new Date(midnight + 60_000))).streak).toEqual({ current: 4, longest: 4 });
    });

    it('a ofensiva vem de todo o histórico, além dos 30 dias da onda, e só da própria conta', async () => {
      const text = await createText(me, 'A');
      const theirs = await createText(other, 'B');
      await getDb()
        .insert(studySession)
        .values(
          Array.from({ length: 45 }, (_, index) => {
            const startedAt = new Date(NOW.getTime() - index * 86_400_000);
            return {
              id: newId(),
              userId: me,
              textId: text.id,
              mode: 'unravel',
              startedAt,
              endedAt: startedAt,
              activeSeconds: 1200,
            };
          }),
        );
      await session(theirs.id, '2026-10-20T12:00:00.000Z', 1200, { userId: other });
      expect((await expectSameAsProgress(NOW)).streak).toEqual({ current: 45, longest: 45 });
      expect((await read(NOW, other)).streak).toEqual({ current: 0, longest: 1 });
    });
  });
});
