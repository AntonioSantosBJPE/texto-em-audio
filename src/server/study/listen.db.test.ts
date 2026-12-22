import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import type { TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { listen, phaseChange, textTable, textVariant, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { deleteText, listTexts, saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { recordListen } from './listen';
import { readStudyText } from './study';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

const NOW = new Date('2026-12-14T12:00:00.000Z');
const minutes = (value: number) => value * 60 * 1000;

describe('gravar escuta (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function save(userId: string, input: TextInput = draft()) {
    const result = await saveText(getDb(), userId, input);
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result.text;
  }
  const rows = () => getDb().select().from(listen);
  const input = (
    textId: string,
    variantId: string,
    overrides: Partial<{ id: string; userId: string; listenedAt: Date; source: 'study' | 'playlist' }> = {},
  ) => ({
    id: newId(),
    userId: me,
    textId,
    variantId,
    listenedAt: new Date(NOW.getTime() - 1000),
    ...overrides,
  });

  describe('C-02: o que é gravado', () => {
    it('grava com a fase do texto no momento, origem study e received_at do servidor', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      const listenedAt = new Date('2026-12-14T11:59:00.000Z');
      const item = input(text.id, variantId, { listenedAt });
      expect(await recordListen(getDb(), me, item, NOW)).toEqual({ status: 'recorded' });
      const [row] = await rows();
      expect(row).toMatchObject({
        id: item.id,
        userId: me,
        textId: text.id,
        variantId,
        phase: 'new',
        source: 'study',
      });
      expect(row?.listenedAt.toISOString()).toBe(listenedAt.toISOString());
      expect(row?.receivedAt.toISOString()).toBe(NOW.toISOString());
    });

    it('origem playlist grava source playlist com a fase do texto; sem origem grava study', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      await getDb().update(textTable).set({ phase: 'practicing' }).where(eq(textTable.id, text.id));
      const fromPlaylist = input(text.id, variantId, { source: 'playlist' });
      const fromStudy = input(text.id, variantId);
      await recordListen(getDb(), me, fromPlaylist, NOW);
      await recordListen(getDb(), me, fromStudy, NOW);
      const byId = new Map((await rows()).map((row) => [row.id, row]));
      expect(byId.get(fromPlaylist.id)).toMatchObject({ source: 'playlist', phase: 'practicing' });
      expect(byId.get(fromStudy.id)).toMatchObject({ source: 'study', phase: 'practicing' });
    });

    it('a fase gravada é a do texto agora, não "novo" fixo', async () => {
      const text = await save(me);
      await getDb().update(textTable).set({ phase: 'practicing' }).where(eq(textTable.id, text.id));
      await recordListen(getDb(), me, input(text.id, text.variants[0]?.id ?? ''), NOW);
      expect((await rows())[0]?.phase).toBe('practicing');
    });

    it('o mesmo ID duas vezes grava uma só e a primeira vale', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      const first = input(text.id, variantId, { listenedAt: new Date('2026-12-14T11:00:00.000Z') });
      await recordListen(getDb(), me, first, NOW);
      const again = await recordListen(
        getDb(),
        me,
        { ...first, listenedAt: new Date('2026-12-14T11:30:00.000Z') },
        new Date(NOW.getTime() + 5000),
      );
      expect(again).toEqual({ status: 'recorded' });
      const all = await rows();
      expect(all).toHaveLength(1);
      expect(all[0]?.listenedAt.toISOString()).toBe('2026-12-14T11:00:00.000Z');
      expect(all[0]?.receivedAt.toISOString()).toBe(NOW.toISOString());
    });

    it('IDs diferentes no mesmo texto são escutas diferentes, inclusive de variantes diferentes', async () => {
      const second = draft().variants[0];
      if (!second) throw new Error('sem variante');
      const text = await save(me, draft({ variants: [...draft().variants, { ...second, label: 'Rápida' }] }));
      await recordListen(getDb(), me, input(text.id, text.variants[0]?.id ?? ''), NOW);
      await recordListen(getDb(), me, input(text.id, text.variants[1]?.id ?? ''), NOW);
      await recordListen(getDb(), me, input(text.id, text.variants[0]?.id ?? ''), NOW);
      expect(await rows()).toHaveLength(3);
    });

    it('texto arquivado também recebe escuta', async () => {
      const text = await save(me);
      await getDb().update(textTable).set({ archivedAt: NOW }).where(eq(textTable.id, text.id));
      await recordListen(getDb(), me, input(text.id, text.variants[0]?.id ?? ''), NOW);
      expect(await rows()).toHaveLength(1);
    });

    it('variante de outro texto não é gravada: a escuta fica sem variante', async () => {
      const mine = await save(me);
      const theirs = await save(other);
      await recordListen(getDb(), me, input(mine.id, theirs.variants[0]?.id ?? ''), NOW);
      const [row] = await rows();
      expect(row).toMatchObject({ textId: mine.id, variantId: null });
    });

    it('variante que não existe (apagada na edição) grava sem variante', async () => {
      const text = await save(me);
      await recordListen(getDb(), me, input(text.id, newId()), NOW);
      expect((await rows())[0]?.variantId).toBeNull();
    });

    it('apagar a variante depois mantém a escuta, sem variante', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      await recordListen(getDb(), me, input(text.id, variantId), NOW);
      await getDb().delete(textVariant).where(eq(textVariant.id, variantId));
      const [row] = await rows();
      expect(row).toMatchObject({ textId: text.id, variantId: null });
    });
  });

  describe('C-13 (1.11b): a fase é a de quando foi ouvida', () => {
    const at = (time: string) => new Date(`2026-12-14T${time}:00.000Z`);
    async function changed(textId: string, fromPhase: string, toPhase: string, when: Date, receivedAt = when) {
      await getDb()
        .insert(phaseChange)
        .values({
          id: newId(),
          userId: me,
          textId,
          fromPhase,
          toPhase,
          selfAssessment: fromPhase === 'new' ? null : 80,
          changedAt: when,
          receivedAt,
        });
      await getDb().update(textTable).set({ phase: toPhase }).where(eq(textTable.id, textId));
    }
    async function phaseHeardAt(textId: string, listenedAt: Date) {
      const item = input(textId, newId(), { listenedAt });
      await recordListen(getDb(), me, item, NOW);
      const [row] = await getDb().select().from(listen).where(eq(listen.id, item.id));
      return row?.phase;
    }

    it.each([
      ['antes de todas as mudanças', '08:00', 'new'],
      ['entre as duas', '09:30', 'unraveling'],
      ['depois da última', '11:00', 'practicing'],
      ['no instante exato de uma mudança', '10:00', 'practicing'],
    ])('escuta %s', async (_name, time, phase) => {
      const text = await save(me);
      await changed(text.id, 'new', 'unraveling', at('09:00'));
      await changed(text.id, 'unraveling', 'practicing', at('10:00'));
      expect(await phaseHeardAt(text.id, at(time))).toBe(phase);
    });

    it('duas mudanças no mesmo instante: vale a ordem de chegada', async () => {
      const text = await save(me);
      await changed(text.id, 'new', 'unraveling', at('09:00'), at('09:01'));
      await changed(text.id, 'unraveling', 'practicing', at('09:00'), at('09:02'));
      expect(await phaseHeardAt(text.id, at('09:00'))).toBe('practicing');
      expect(await phaseHeardAt(text.id, at('08:00'))).toBe('new');
    });

    it('mudança de outro texto não conta', async () => {
      const text = await save(me);
      const another = await save(me, draft());
      await changed(another.id, 'new', 'unraveling', at('09:00'));
      expect(await phaseHeardAt(text.id, at('10:00'))).toBe('new');
    });

    // O banco não impede a linha; a subconsulta filtra pela conta do texto (antes e depois do instante ouvido).
    it.each([
      ['anterior à escuta', '09:00'],
      ['posterior à escuta', '11:00'],
    ])('mudança de fase de outra conta, %s, não conta', async (_name, time) => {
      const text = await save(me);
      await getDb()
        .insert(phaseChange)
        .values({
          id: newId(),
          userId: other,
          textId: text.id,
          fromPhase: 'practicing',
          toPhase: 'mastering',
          selfAssessment: 80,
          changedAt: at(time),
        });
      expect(await phaseHeardAt(text.id, at('10:00'))).toBe('new');
    });

    it('o reenvio depois de outra mudança não altera a fase gravada', async () => {
      const text = await save(me);
      await changed(text.id, 'new', 'unraveling', at('09:00'));
      const item = input(text.id, newId(), { listenedAt: at('11:00') });
      await recordListen(getDb(), me, item, NOW);
      await changed(text.id, 'unraveling', 'practicing', at('10:00'));
      await recordListen(getDb(), me, item, NOW);
      expect((await rows()).map((row) => row.phase)).toEqual(['unraveling']);
    });
  });

  describe('C-02: o que não é gravado e responde como gravado (D14)', () => {
    it('texto de outra conta: nada gravado, mesma resposta', async () => {
      const theirs = await save(other);
      const result = await recordListen(getDb(), me, input(theirs.id, theirs.variants[0]?.id ?? ''), NOW);
      expect(result).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(0);
    });

    it('texto que não existe: nada gravado, mesma resposta', async () => {
      expect(await recordListen(getDb(), me, input(newId(), newId()), NOW)).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(0);
    });

    it('texto apagado: nada gravado, mesma resposta', async () => {
      const text = await save(me);
      await deleteText(getDb(), me, text.id);
      const result = await recordListen(getDb(), me, input(text.id, text.variants[0]?.id ?? ''), NOW);
      expect(result).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(0);
    });

    it('ID que já é de outra conta não grava nem sobrescreve', async () => {
      const mine = await save(me);
      const theirs = await save(other);
      const item = input(theirs.id, theirs.variants[0]?.id ?? '', { userId: other });
      await recordListen(getDb(), other, item, NOW);
      const result = await recordListen(getDb(), me, { ...item, userId: me, textId: mine.id }, NOW);
      expect(result).toEqual({ status: 'recorded' });
      const all = await rows();
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({ userId: other, textId: theirs.id });
    });
  });

  describe('C-03: conta trocada em outra aba', () => {
    it('sessão de outra conta que a da fila: não grava e responde wrong_account (a fila guarda o item)', async () => {
      const mine = await save(me);
      const item = input(mine.id, mine.variants[0]?.id ?? '', { userId: me });
      // A fila é de `me`; a sessão do cookie já é de `other`.
      expect(await recordListen(getDb(), other, item, NOW)).toEqual({ status: 'wrong_account' });
      expect(await rows()).toHaveLength(0);
      // A dona, com a sessão certa, grava o mesmo item.
      expect(await recordListen(getDb(), me, item, NOW)).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(1);
    });
  });

  describe('C-02: horário do aparelho', () => {
    it('além de 5 min no futuro é recusado e nada é gravado', async () => {
      const text = await save(me);
      const item = input(text.id, text.variants[0]?.id ?? '', {
        listenedAt: new Date(NOW.getTime() + LISTEN_FUTURE_TOLERANCE_MS + 1),
      });
      expect(await recordListen(getDb(), me, item, NOW)).toEqual({ status: 'rejected' });
      expect(await rows()).toHaveLength(0);
    });

    it('exatamente 5 min no futuro passa; o passado, de qualquer idade, também', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      const edge = input(text.id, variantId, { listenedAt: new Date(NOW.getTime() + minutes(5)) });
      expect(await recordListen(getDb(), me, edge, NOW)).toEqual({ status: 'recorded' });
      const old = input(text.id, variantId, { listenedAt: new Date(NOW.getTime() - 3 * 24 * minutes(60)) });
      expect(await recordListen(getDb(), me, old, NOW)).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(2);
    });

    it('a recusa por horário vale antes de tudo: com o relógio do servidor alcançando, o reenvio grava', async () => {
      const text = await save(me);
      const item = input(text.id, text.variants[0]?.id ?? '', { listenedAt: new Date(NOW.getTime() + minutes(8)) });
      expect(await recordListen(getDb(), me, item, NOW)).toEqual({ status: 'rejected' });
      expect(await recordListen(getDb(), me, item, new Date(NOW.getTime() + minutes(4)))).toEqual({
        status: 'recorded',
      });
      expect(await rows()).toHaveLength(1);
    });
  });

  describe('C-13: a leitura do texto traz as escutas', () => {
    async function read(userId: string, textId: string) {
      const result = await readStudyText(getDb(), userId, textId);
      if (result.status !== 'found') throw new Error('esperava found');
      return result.text.listens;
    }

    it('sem escuta, total zero e nenhuma fase', async () => {
      const text = await save(me);
      expect(await read(me, text.id)).toEqual({ total: 0, byPhase: [] });
    });

    it('soma as variantes e divide por fase, na ordem das fases', async () => {
      const second = draft().variants[0];
      if (!second) throw new Error('sem variante');
      const text = await save(me, draft({ variants: [...draft().variants, { ...second, label: 'Rápida' }] }));
      const [a, b] = text.variants;
      await recordListen(getDb(), me, input(text.id, a?.id ?? ''), NOW);
      await recordListen(getDb(), me, input(text.id, b?.id ?? ''), NOW);
      await getDb().update(textTable).set({ phase: 'mastering' }).where(eq(textTable.id, text.id));
      await recordListen(getDb(), me, input(text.id, a?.id ?? ''), NOW);
      expect(await read(me, text.id)).toEqual({
        total: 3,
        byPhase: [
          { phase: 'new', count: 2 },
          { phase: 'mastering', count: 1 },
        ],
      });
    });

    it('escuta de outro usuário ou de outro texto não entra na conta', async () => {
      const text = await save(me);
      const another = await save(me, draft());
      await recordListen(getDb(), me, input(another.id, another.variants[0]?.id ?? ''), NOW);
      // Linha de outra conta apontando para o meu texto (não nasce pela API; o filtro de dono é a defesa).
      await getDb().insert(listen).values({
        id: newId(),
        userId: other,
        textId: text.id,
        phase: 'new',
        source: 'study',
        listenedAt: NOW,
      });
      expect(await read(me, text.id)).toEqual({ total: 0, byPhase: [] });
    });
  });

  describe('C-13: total e última escuta na lista', () => {
    it('soma as variantes, traz a escuta mais recente e deixa zero e nulo sem escuta', async () => {
      const second = draft().variants[0];
      if (!second) throw new Error('sem variante');
      const text = await save(
        me,
        draft({ title: 'Com escuta', variants: [...draft().variants, { ...second, label: 'Rápida' }] }),
      );
      const none = await save(me, draft({ title: 'Sem escuta' }));
      const [a, b] = text.variants;
      await recordListen(
        getDb(),
        me,
        input(text.id, a?.id ?? '', { listenedAt: new Date('2026-12-14T09:00:00.000Z') }),
        NOW,
      );
      await recordListen(
        getDb(),
        me,
        input(text.id, b?.id ?? '', { listenedAt: new Date('2026-12-14T11:00:00.000Z') }),
        NOW,
      );
      await recordListen(
        getDb(),
        me,
        input(text.id, a?.id ?? '', { listenedAt: new Date('2026-12-14T10:00:00.000Z') }),
        NOW,
      );
      const list = await listTexts(getDb(), me);
      const pick = (id: string) => list.find((item) => item.id === id);
      expect(pick(text.id)).toMatchObject({ listens: 3, lastListenAt: '2026-12-14T11:00:00.000Z' });
      expect(pick(none.id)).toMatchObject({ listens: 0, lastListenAt: null });
    });

    it('escuta de outra conta apontando para o meu texto não entra', async () => {
      const text = await save(me);
      await getDb().insert(listen).values({
        id: newId(),
        userId: other,
        textId: text.id,
        phase: 'new',
        source: 'study',
        listenedAt: NOW,
      });
      expect(await listTexts(getDb(), me)).toMatchObject([{ listens: 0, lastListenAt: null }]);
    });
  });

  it('o banco recusa apagar texto que tem escuta (a regra de apagar só sem escuta)', async () => {
    const text = await save(me);
    await recordListen(getDb(), me, input(text.id, text.variants[0]?.id ?? ''), NOW);
    await expect(getDb().delete(textTable).where(eq(textTable.id, text.id))).rejects.toThrow();
  });
});
