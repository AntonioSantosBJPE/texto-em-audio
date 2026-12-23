import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@/domain/settings';
import { newId } from '@/shared/lib/id';
import { dailyGoalChange, user, userSettings } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { readStudyText } from '../study/study';
import { saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { readSettings, saveSettings } from './settings';

// Borda: o gerador de ID, para forçar uma falha no fim da transação.
const ids = vi.hoisted(() => ({ next: undefined as string | undefined }));
vi.mock('@/shared/lib/id', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/shared/lib/id')>();
  return { ...original, newId: () => ids.next ?? original.newId() };
});

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

async function changes(db: TestDb, userId: string) {
  return db
    .select({ from: dailyGoalChange.fromMinutes, to: dailyGoalChange.toMinutes })
    .from(dailyGoalChange)
    .where(eq(dailyGoalChange.userId, userId));
}

describe('ajustes (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'eu');
  });

  describe('C-01', () => {
    it('conta sem linha lê os padrões e a leitura não cria linha', async () => {
      expect(await readSettings(getDb(), me)).toEqual(DEFAULT_SETTINGS);
      expect(await getDb().select().from(userSettings).where(eq(userSettings.userId, me))).toEqual([]);
    });

    it('salvar devolve status saved com os ajustes gravados', async () => {
      expect(await saveSettings(getDb(), me, { dailyGoalMinutes: 45 })).toEqual({
        status: 'saved',
        settings: { ...DEFAULT_SETTINGS, dailyGoalMinutes: 45 },
      });
    });

    it('salvar um campo grava só ele e mantém os demais', async () => {
      await saveSettings(getDb(), me, { defaultTextLanguage: 'es' });
      expect(await readSettings(getDb(), me)).toEqual({ ...DEFAULT_SETTINGS, defaultTextLanguage: 'es' });
      await saveSettings(getDb(), me, { dailyGoalMinutes: 45 });
      expect(await readSettings(getDb(), me)).toEqual({
        ...DEFAULT_SETTINGS,
        defaultTextLanguage: 'es',
        dailyGoalMinutes: 45,
      });
    });

    it('C-07: o desconto do toque padrão é 150, salva sem mexer nos outros campos e vale por usuário', async () => {
      const outro = await createUser(getDb(), 'outro');
      expect((await readSettings(getDb(), me)).markOffsetMs).toBe(150);
      await saveSettings(getDb(), me, { dailyGoalMinutes: 45 });
      await saveSettings(getDb(), me, { markOffsetMs: 225 });
      expect(await readSettings(getDb(), me)).toEqual({ ...DEFAULT_SETTINGS, dailyGoalMinutes: 45, markOffsetMs: 225 });
      expect((await readSettings(getDb(), outro)).markOffsetMs).toBe(150);
      await saveSettings(getDb(), outro, { markOffsetMs: 0 });
      expect((await readSettings(getDb(), outro)).markOffsetMs).toBe(0);
      expect((await readSettings(getDb(), me)).markOffsetMs).toBe(225);
      // Mudar o desconto não é mudança de meta.
      expect(await changes(getDb(), me)).toEqual([{ from: 20, to: 45 }]);
    });

    it('C-16: a velocidade padrão é 1, salva sem mexer nos outros campos, vale por usuário e o Praticar a lê', async () => {
      const outro = await createUser(getDb(), 'outro');
      expect((await readSettings(getDb(), me)).defaultPlaybackRate).toBe(1);
      await saveSettings(getDb(), me, { markOffsetMs: 225 });
      await saveSettings(getDb(), me, { defaultPlaybackRate: 0.75 });
      expect(await readSettings(getDb(), me)).toEqual({
        ...DEFAULT_SETTINGS,
        markOffsetMs: 225,
        defaultPlaybackRate: 0.75,
      });
      await saveSettings(getDb(), me, { dailyGoalMinutes: 30 });
      expect((await readSettings(getDb(), me)).defaultPlaybackRate).toBe(0.75);
      expect((await readSettings(getDb(), outro)).defaultPlaybackRate).toBe(1);
      const saved = await saveText(getDb(), me, draft());
      if (saved.status !== 'saved') throw new Error('esperava salvo');
      const result = await readStudyText(getDb(), me, saved.text.id);
      expect(result.status === 'found' && result.text.defaultPlaybackRate).toBe(0.75);
    });

    it('C-16: o banco ainda recusa velocidade fora das cinco', async () => {
      await saveSettings(getDb(), me, { defaultPlaybackRate: 0.9 });
      await expect(
        getDb().transaction((tx) =>
          tx.update(userSettings).set({ defaultPlaybackRate: 2 }).where(eq(userSettings.userId, me)),
        ),
      ).rejects.toThrow();
      expect((await readSettings(getDb(), me)).defaultPlaybackRate).toBe(0.9);
    });

    it('C-06: o fuso padrão é Recife, salva sem mexer nos outros campos, vale por usuário e o Detalhe o lê', async () => {
      const outro = await createUser(getDb(), 'outro');
      expect((await readSettings(getDb(), me)).timezone).toBe('America/Recife');
      await saveSettings(getDb(), me, { markOffsetMs: 225 });
      await saveSettings(getDb(), me, { timezone: 'America/Manaus' });
      expect(await readSettings(getDb(), me)).toEqual({
        ...DEFAULT_SETTINGS,
        markOffsetMs: 225,
        timezone: 'America/Manaus',
      });
      await saveSettings(getDb(), me, { dailyGoalMinutes: 30 });
      expect((await readSettings(getDb(), me)).timezone).toBe('America/Manaus');
      expect((await readSettings(getDb(), outro)).timezone).toBe('America/Recife');
      const saved = await saveText(getDb(), me, draft());
      if (saved.status !== 'saved') throw new Error('esperava salvo');
      const result = await readStudyText(getDb(), me, saved.text.id);
      expect(result.status === 'found' && result.text.timezone).toBe('America/Manaus');
      // Mudar o fuso não é mudança de meta.
      expect(await changes(getDb(), me)).toEqual([{ from: 20, to: 30 }]);
    });

    it('C-06: sem linha em Ajustes, o Detalhe usa o fuso padrão', async () => {
      const saved = await saveText(getDb(), me, draft());
      if (saved.status !== 'saved') throw new Error('esperava salvo');
      const result = await readStudyText(getDb(), me, saved.text.id);
      expect(result.status === 'found' && result.text.timezone).toBe('America/Recife');
    });

    it('C-06: o banco recusa fuso fora dos quatro do Brasil', async () => {
      await saveSettings(getDb(), me, { timezone: 'America/Noronha' });
      for (const bad of ['America/Sao_Paulo', 'UTC', '']) {
        // biome-ignore lint/performance/noAwaitInLoops: o teste usa uma conexão só, uma tentativa de cada vez
        await expect(
          getDb().transaction((tx) =>
            tx.update(userSettings).set({ timezone: bad }).where(eq(userSettings.userId, me)),
          ),
        ).rejects.toThrow();
      }
      expect((await readSettings(getDb(), me)).timezone).toBe('America/Noronha');
    });

    it('C-06: linha editada à mão com fuso desconhecido faz a leitura lançar, não devolver lixo', async () => {
      await saveSettings(getDb(), me, { dailyGoalMinutes: 25 });
      await getDb().execute(sql`alter table user_settings drop constraint user_settings_timezone_check`);
      await getDb().update(userSettings).set({ timezone: 'Marte/Olympus' }).where(eq(userSettings.userId, me));
      await expect(readSettings(getDb(), me)).rejects.toThrow('Fuso desconhecido');
    });

    it('C-07: o banco recusa desconto fora de 0 a 500 ou fora do passo de 25', async () => {
      await saveSettings(getDb(), me, { markOffsetMs: 100 });
      for (const bad of [-25, 525, 110]) {
        // Cada tentativa numa transação própria: o erro do banco não pode estragar a seguinte.
        // biome-ignore lint/performance/noAwaitInLoops: o teste usa uma conexão só, uma tentativa de cada vez
        await expect(
          getDb().transaction((tx) =>
            tx.update(userSettings).set({ markOffsetMs: bad }).where(eq(userSettings.userId, me)),
          ),
        ).rejects.toThrow();
      }
      expect((await readSettings(getDb(), me)).markOffsetMs).toBe(100);
    });

    it('chave presente com undefined não apaga o valor gravado', async () => {
      await saveSettings(getDb(), me, { dailyGoalMinutes: 45 });
      await saveSettings(getDb(), me, { defaultTextLanguage: 'fr', dailyGoalMinutes: undefined });
      expect(await readSettings(getDb(), me)).toEqual({
        ...DEFAULT_SETTINGS,
        defaultTextLanguage: 'fr',
        dailyGoalMinutes: 45,
      });
    });
  });

  describe('C-02: idiomas iguais, inclusive contra o valor gravado, não gravam nada', () => {
    it('os dois no mesmo patch (sem linha antes)', async () => {
      expect(await saveSettings(getDb(), me, { defaultTextLanguage: 'es', defaultTranslationLanguage: 'es' })).toEqual({
        status: 'languages-conflict',
      });
      expect(await getDb().select().from(userSettings).where(eq(userSettings.userId, me))).toEqual([]);
    });

    it('texto igual à tradução padrão (sem linha antes)', async () => {
      expect(await saveSettings(getDb(), me, { defaultTextLanguage: 'pt-BR' })).toEqual({
        status: 'languages-conflict',
      });
      expect(await getDb().select().from(userSettings).where(eq(userSettings.userId, me))).toEqual([]);
    });

    it('tradução igual ao texto já gravado', async () => {
      await saveSettings(getDb(), me, { defaultTextLanguage: 'it' });
      expect(await saveSettings(getDb(), me, { defaultTranslationLanguage: 'it' })).toEqual({
        status: 'languages-conflict',
      });
      expect(await readSettings(getDb(), me)).toEqual({ ...DEFAULT_SETTINGS, defaultTextLanguage: 'it' });
    });
  });

  describe('C-03: histórico da meta', () => {
    it('mudar de 20 para 30 gera 20→30; reenviar 30 ou mudar só o idioma não gera outro', async () => {
      await saveSettings(getDb(), me, { dailyGoalMinutes: 30 });
      expect(await changes(getDb(), me)).toEqual([{ from: 20, to: 30 }]);
      await saveSettings(getDb(), me, { dailyGoalMinutes: 30 });
      await saveSettings(getDb(), me, { defaultTextLanguage: 'de' });
      expect(await changes(getDb(), me)).toEqual([{ from: 20, to: 30 }]);
    });

    it('a primeira gravação com a meta padrão não gera mudança', async () => {
      await saveSettings(getDb(), me, { dailyGoalMinutes: 20 });
      expect(await changes(getDb(), me)).toEqual([]);
    });

    it('ID e horário são do servidor', async () => {
      await saveSettings(getDb(), me, { dailyGoalMinutes: 30 });
      const [row] = await getDb().select().from(dailyGoalChange).where(eq(dailyGoalChange.userId, me));
      expect(row?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
      expect(Math.abs((row?.changedAt.getTime() ?? 0) - Date.now())).toBeLessThan(60_000);
    });

    it('se a transação falha na gravação da mudança de meta, o ajuste também não fica gravado', async () => {
      await saveSettings(getDb(), me, { defaultTranslationLanguage: 'es' });
      const taken = newId();
      await getDb().insert(dailyGoalChange).values({ id: taken, userId: me, fromMinutes: 1, toMinutes: 2 });
      ids.next = taken; // ID repetido: o insert da mudança falha depois do update dos ajustes
      await expect(saveSettings(getDb(), me, { dailyGoalMinutes: 60, defaultTextLanguage: 'fr' })).rejects.toThrow();
      ids.next = undefined;
      expect(await readSettings(getDb(), me)).toEqual({ ...DEFAULT_SETTINGS, defaultTranslationLanguage: 'es' });
      expect(await changes(getDb(), me)).toEqual([{ from: 1, to: 2 }]);
    });
  });

  describe('2.1c C-03: configurações dos cards', () => {
    it('os padrões são 20, 200, misturados e os dois tipos', async () => {
      await saveSettings(getDb(), me, { dailyGoalMinutes: 25 });
      expect(await readSettings(getDb(), me)).toMatchObject({
        newCardsPerDay: 20,
        reviewsPerDay: 200,
        newCardOrder: 'mixed',
        listeningCards: true,
        readingCards: true,
      });
    });

    it('cada campo salva sozinho e mantém os outros', async () => {
      await saveSettings(getDb(), me, { newCardsPerDay: 0 });
      await saveSettings(getDb(), me, { reviewsPerDay: 25 });
      await saveSettings(getDb(), me, { newCardOrder: 'last' });
      await saveSettings(getDb(), me, { listeningCards: false });
      const expected = {
        ...DEFAULT_SETTINGS,
        newCardsPerDay: 0,
        reviewsPerDay: 25,
        newCardOrder: 'last',
        listeningCards: false,
      };
      expect(await readSettings(getDb(), me)).toEqual(expected);
      await saveSettings(getDb(), me, { dailyGoalMinutes: 30 });
      expect(await readSettings(getDb(), me)).toEqual({ ...expected, dailyGoalMinutes: 30 });
    });

    it('D9: o último tipo não desliga; o resto do patch é salvo e a resposta traz o que vale', async () => {
      await saveSettings(getDb(), me, { listeningCards: false });
      const expected = { ...DEFAULT_SETTINGS, listeningCards: false, newCardsPerDay: 35 };
      expect(await saveSettings(getDb(), me, { readingCards: false, newCardsPerDay: 35 })).toEqual({
        status: 'saved',
        settings: expected,
      });
      expect(await readSettings(getDb(), me)).toEqual(expected);
    });

    it('D9: os dois desligados no mesmo patch não mudam os tipos', async () => {
      await saveSettings(getDb(), me, { listeningCards: false, readingCards: false });
      expect(await readSettings(getDb(), me)).toEqual(DEFAULT_SETTINGS);
    });

    it('trocar o tipo ligado num só patch vale', async () => {
      await saveSettings(getDb(), me, { listeningCards: false });
      await saveSettings(getDb(), me, { listeningCards: true, readingCards: false });
      expect(await readSettings(getDb(), me)).toMatchObject({ listeningCards: true, readingCards: false });
    });

    it('o banco recusa limite fora da faixa ou do passo, ordem desconhecida e os dois tipos desligados', async () => {
      await saveSettings(getDb(), me, { newCardsPerDay: 100, reviewsPerDay: 1000 });
      const bad: Partial<typeof userSettings.$inferInsert>[] = [
        { newCardsPerDay: -5 },
        { newCardsPerDay: 105 },
        { newCardsPerDay: 12 },
        { reviewsPerDay: 0 },
        { reviewsPerDay: 1025 },
        { reviewsPerDay: 30 },
        { newCardOrder: 'first' },
        { listeningCards: false, readingCards: false },
      ];
      for (const values of bad) {
        // biome-ignore lint/performance/noAwaitInLoops: o teste usa uma conexão só, uma tentativa de cada vez
        await expect(
          getDb().transaction((tx) => tx.update(userSettings).set(values).where(eq(userSettings.userId, me))),
        ).rejects.toThrow();
      }
      expect(await readSettings(getDb(), me)).toEqual({
        ...DEFAULT_SETTINGS,
        newCardsPerDay: 100,
        reviewsPerDay: 1000,
      });
    });
  });

  it('C-04: um usuário não lê nem altera os ajustes de outro', async () => {
    const other = await createUser(getDb(), 'outra');
    await saveSettings(getDb(), other, { defaultTextLanguage: 'it', dailyGoalMinutes: 90 });
    expect(await readSettings(getDb(), me)).toEqual(DEFAULT_SETTINGS);
    await saveSettings(getDb(), me, { defaultTextLanguage: 'fr' });
    expect(await readSettings(getDb(), other)).toEqual({
      ...DEFAULT_SETTINGS,
      defaultTextLanguage: 'it',
      dailyGoalMinutes: 90,
    });
    expect(await changes(getDb(), me)).toEqual([]);
  });
});
