import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import type { TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { studySession, textTable, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { deleteText, listTexts, saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { type RecordStudySessionInput, recordStudySession } from './study-session';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

type TextSession = Extract<RecordStudySessionInput, { textId: string }>;

const NOW = new Date('2026-12-14T12:00:00.000Z');
const at = (secondsAgo: number) => new Date(NOW.getTime() - secondsAgo * 1000);

describe('gravar sessão de estudo (banco)', () => {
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
  const rows = () => getDb().select().from(studySession);
  const input = (textId: string, variantId: string, overrides: Partial<TextSession> = {}): TextSession => ({
    id: newId(),
    userId: me,
    textId,
    variantId,
    mode: 'unravel',
    startedAt: at(120),
    endedAt: at(60),
    activeSeconds: 60,
    ...overrides,
  });

  describe('C-02: o que é gravado', () => {
    it('grava a sessão com o horário do aparelho e received_at do servidor', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      const item = input(text.id, variantId, { mode: 'master', activeSeconds: 75 });
      expect(await recordStudySession(getDb(), me, item, NOW)).toEqual({ status: 'recorded' });
      const [row] = await rows();
      expect(row).toMatchObject({
        id: item.id,
        userId: me,
        textId: text.id,
        variantId,
        mode: 'master',
        activeSeconds: 75,
      });
      expect(row?.startedAt).toEqual(item.startedAt);
      expect(row?.endedAt).toEqual(item.endedAt);
      expect(row?.receivedAt).toEqual(NOW);
    });

    it('reenviar a mesma batida não duplica nem muda nada', async () => {
      const text = await save(me);
      const item = input(text.id, text.variants[0]?.id ?? '');
      await recordStudySession(getDb(), me, item, NOW);
      const [before] = await rows();
      await recordStudySession(getDb(), me, item, new Date(NOW.getTime() + 5000));
      const after = await rows();
      expect(after).toHaveLength(1);
      expect(after[0]).toEqual(before);
    });

    it('total maior sobe active_seconds e ended_at; started_at, mode, variant_id e received_at ficam', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      const first = input(text.id, variantId, {
        mode: 'practice',
        startedAt: at(300),
        endedAt: at(240),
        activeSeconds: 60,
      });
      await recordStudySession(getDb(), me, first, NOW);
      const later = new Date(NOW.getTime() + 60_000);
      await recordStudySession(
        getDb(),
        me,
        { ...first, mode: 'master', startedAt: at(200), endedAt: at(-30), activeSeconds: 90, variantId: newId() },
        later,
      );
      const [row] = await rows();
      expect(row).toMatchObject({ mode: 'practice', variantId, activeSeconds: 90 });
      expect(row?.startedAt).toEqual(first.startedAt);
      expect(row?.endedAt).toEqual(at(-30));
      expect(row?.receivedAt).toEqual(NOW);
    });

    it('total menor depois do maior não desce: a ordem de chegada não importa', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      const second = input(text.id, variantId, { startedAt: at(300), endedAt: at(30), activeSeconds: 270 });
      await recordStudySession(getDb(), me, second, NOW);
      await recordStudySession(getDb(), me, { ...second, endedAt: at(150), activeSeconds: 150 }, NOW);
      const [row] = await rows();
      expect(row?.activeSeconds).toBe(270);
      expect(row?.endedAt).toEqual(at(30));
    });

    it('variante de outro texto grava variant_id nulo', async () => {
      const mine = await save(me);
      const another = await save(me);
      await recordStudySession(getDb(), me, input(mine.id, another.variants[0]?.id ?? ''), NOW);
      const [row] = await rows();
      expect(row?.variantId).toBeNull();
      expect(row?.textId).toBe(mine.id);
    });

    it('sessões de modos e variantes diferentes do mesmo texto são linhas separadas', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      await recordStudySession(getDb(), me, input(text.id, variantId, { mode: 'unravel' }), NOW);
      await recordStudySession(getDb(), me, input(text.id, variantId, { mode: 'practice' }), NOW);
      expect((await rows()).map((row) => row.mode).sort()).toEqual(['practice', 'unravel']);
    });
  });

  describe('2.1b C-07: a sessão de cards, sem texto', () => {
    const cards = (
      overrides: { id?: string; activeSeconds?: number; userId?: string } = {},
    ): RecordStudySessionInput => ({
      id: newId(),
      userId: me,
      textId: null,
      variantId: null,
      mode: 'cards',
      startedAt: at(120),
      endedAt: at(60),
      activeSeconds: 40,
      ...overrides,
    });

    it('grava sem texto, sobe o total no reenvio e não baixa', async () => {
      const item = cards();
      expect(await recordStudySession(getDb(), me, item, NOW)).toEqual({ status: 'recorded' });
      await recordStudySession(getDb(), me, { ...item, activeSeconds: 55 }, NOW);
      await recordStudySession(getDb(), me, { ...item, activeSeconds: 45 }, NOW);
      expect(await rows()).toMatchObject([
        { id: item.id, userId: me, textId: null, variantId: null, mode: 'cards', activeSeconds: 55 },
      ]);
    });

    it('abaixo de 30 s não cria linha, e outra conta não grava', async () => {
      await recordStudySession(getDb(), me, cards({ activeSeconds: 29 }), NOW);
      expect(await recordStudySession(getDb(), me, cards({ userId: other }), NOW)).toEqual({ status: 'wrong_account' });
      expect(await rows()).toEqual([]);
    });

    it('o mesmo ID não passa de uma sessão de cards para uma de texto, nem o contrário, nem muda de conta', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      const review = cards();
      const study = input(text.id, variantId);
      await recordStudySession(getDb(), me, review, NOW);
      await recordStudySession(getDb(), me, study, NOW);
      await recordStudySession(getDb(), me, { ...input(text.id, variantId), id: review.id, activeSeconds: 61 }, NOW);
      await recordStudySession(getDb(), me, cards({ id: study.id, activeSeconds: 61 }), NOW);
      await recordStudySession(getDb(), other, cards({ id: review.id, userId: other, activeSeconds: 61 }), NOW);
      const stored = await rows();
      expect(stored.map((row) => [row.id, row.userId, row.activeSeconds]).sort()).toEqual(
        [
          [review.id, me, 40],
          [study.id, me, 60],
        ].sort(),
      );
    });

    it('sessão de cards não prende o apagar do texto', async () => {
      const text = await save(me);
      await recordStudySession(getDb(), me, cards(), NOW);
      expect((await listTexts(getDb(), me))[0]?.hasHistory).toBe(false);
      expect(await deleteText(getDb(), me, text.id)).toEqual({ status: 'ok' });
      expect(await rows()).toHaveLength(1);
    });
  });

  describe('C-03: a conta da fila', () => {
    it('aceita quando o userId do corpo é o da sessão', async () => {
      const text = await save(me);
      expect(await recordStudySession(getDb(), me, input(text.id, text.variants[0]?.id ?? ''), NOW)).toEqual({
        status: 'recorded',
      });
      expect(await rows()).toHaveLength(1);
    });

    it('wrong_account com outro userId: nada é gravado', async () => {
      const text = await save(me);
      const item = input(text.id, text.variants[0]?.id ?? '', { userId: other });
      expect(await recordStudySession(getDb(), me, item, NOW)).toEqual({ status: 'wrong_account' });
      expect(await rows()).toHaveLength(0);
    });

    it('fim mais de 5 min à frente do servidor é rejected e não grava; no limite grava', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      const tooFar = new Date(NOW.getTime() + LISTEN_FUTURE_TOLERANCE_MS + 1);
      const rejected = input(text.id, variantId, { startedAt: at(100), endedAt: tooFar });
      expect(await recordStudySession(getDb(), me, rejected, NOW)).toEqual({ status: 'rejected' });
      expect(await rows()).toHaveLength(0);
      const edge = input(text.id, variantId, {
        startedAt: at(100),
        endedAt: new Date(NOW.getTime() + LISTEN_FUTURE_TOLERANCE_MS),
        activeSeconds: 60,
      });
      expect(await recordStudySession(getDb(), me, edge, NOW)).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(1);
    });
  });

  describe('C-05: abaixo de 30 s', () => {
    it('29 s sem linha prévia é descartada com recorded, sem linha; 30 s grava', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      expect(await recordStudySession(getDb(), me, input(text.id, variantId, { activeSeconds: 29 }), NOW)).toEqual({
        status: 'recorded',
      });
      expect(await rows()).toHaveLength(0);
      await recordStudySession(getDb(), me, input(text.id, variantId, { activeSeconds: 30 }), NOW);
      expect(await rows()).toHaveLength(1);
    });

    it('modo playlist: 4 s não grava e 5 s grava; os outros modos seguem em 30 s', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      const playlist = (activeSeconds: number) => input(text.id, variantId, { mode: 'playlist', activeSeconds });
      await recordStudySession(getDb(), me, playlist(4), NOW);
      expect(await rows()).toHaveLength(0);
      await recordStudySession(getDb(), me, { ...playlist(5), mode: 'practice' }, NOW);
      expect(await rows()).toHaveLength(0);
      const item = playlist(5);
      await recordStudySession(getDb(), me, item, NOW);
      expect(await rows()).toMatchObject([{ id: item.id, mode: 'playlist', activeSeconds: 5 }]);
    });

    it('linha que já existe abaixo de 30 s ainda sobe: a regra do limiar vale só para criar', async () => {
      const text = await save(me);
      const item = input(text.id, text.variants[0]?.id ?? '', { activeSeconds: 20 });
      await getDb().insert(studySession).values({
        id: item.id,
        userId: me,
        textId: text.id,
        variantId: null,
        mode: 'unravel',
        startedAt: item.startedAt,
        endedAt: item.endedAt,
        activeSeconds: 12,
      });
      await recordStudySession(getDb(), me, item, NOW);
      expect((await rows())[0]?.activeSeconds).toBe(20);
    });

    it('com linha prévia, a batida de total pequeno passa (o total só sobe)', async () => {
      const text = await save(me);
      const item = input(text.id, text.variants[0]?.id ?? '', { activeSeconds: 40 });
      await recordStudySession(getDb(), me, item, NOW);
      await recordStudySession(getDb(), me, { ...item, activeSeconds: 10 }, NOW);
      expect((await rows())[0]?.activeSeconds).toBe(40);
      await recordStudySession(getDb(), me, { ...item, activeSeconds: 41 }, NOW);
      expect((await rows())[0]?.activeSeconds).toBe(41);
    });
  });

  describe('C-08: outra conta, outro texto, texto apagado', () => {
    it('texto de outra conta: recorded sem linha, e o ID da outra conta continua dela', async () => {
      const theirs = await save(other);
      expect(
        await recordStudySession(
          getDb(),
          me,
          input(theirs.id, theirs.variants[0]?.id ?? '', { activeSeconds: 90 }),
          NOW,
        ),
      ).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(0);
    });

    it('batida com o ID da sessão de outra conta não altera a linha dela', async () => {
      const theirs = await save(other);
      const mine = await save(me);
      const theirItem = input(theirs.id, theirs.variants[0]?.id ?? '', { userId: other, activeSeconds: 50 });
      await recordStudySession(getDb(), other, theirItem, NOW);
      const [before] = await rows();
      const hijack = {
        ...input(mine.id, mine.variants[0]?.id ?? ''),
        id: theirItem.id,
        activeSeconds: 600,
        endedAt: at(-120),
      };
      expect(await recordStudySession(getDb(), me, hijack, NOW)).toEqual({ status: 'recorded' });
      const all = await rows();
      expect(all).toHaveLength(1);
      expect(all[0]).toEqual(before);
    });

    it('batida com o ID da sessão de outro texto da mesma conta não altera a linha', async () => {
      const first = await save(me);
      const second = await save(me);
      const item = input(first.id, first.variants[0]?.id ?? '', { activeSeconds: 50 });
      await recordStudySession(getDb(), me, item, NOW);
      const [before] = await rows();
      await recordStudySession(
        getDb(),
        me,
        { ...item, textId: second.id, variantId: second.variants[0]?.id ?? '', activeSeconds: 500, endedAt: at(-120) },
        NOW,
      );
      const all = await rows();
      expect(all).toHaveLength(1);
      expect(all[0]).toEqual(before);
    });

    it('texto apagado ou inexistente vira recorded sem linha e sem erro', async () => {
      const text = await save(me);
      const variantId = text.variants[0]?.id ?? '';
      await deleteText(getDb(), me, text.id);
      expect(await recordStudySession(getDb(), me, input(text.id, variantId), NOW)).toEqual({ status: 'recorded' });
      expect(await recordStudySession(getDb(), me, input(newId(), newId()), NOW)).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(0);
    });
  });

  describe('C-07: a sessão trava o apagar', () => {
    it('deleteText recusa com só uma sessão, sem apagar nada; texto sem evento apaga', async () => {
      const studied = await save(me);
      const free = await save(me);
      await recordStudySession(getDb(), me, input(studied.id, studied.variants[0]?.id ?? ''), NOW);
      expect(await deleteText(getDb(), me, studied.id)).toEqual({ status: 'has_history' });
      expect(await getDb().select().from(textTable).where(eq(textTable.id, studied.id))).toHaveLength(1);
      expect(await rows()).toHaveLength(1);
      expect(await deleteText(getDb(), me, free.id)).toEqual({ status: 'ok' });
    });

    it('listTexts marca hasHistory só no texto com sessão', async () => {
      const studied = await save(me);
      const free = await save(me);
      await recordStudySession(getDb(), me, input(studied.id, studied.variants[0]?.id ?? ''), NOW);
      const list = await listTexts(getDb(), me);
      expect(list.find((item) => item.id === studied.id)?.hasHistory).toBe(true);
      expect(list.find((item) => item.id === free.id)?.hasHistory).toBe(false);
    });

    it('sessão abaixo de 30 s não existe e não trava o apagar', async () => {
      const text = await save(me);
      await recordStudySession(getDb(), me, input(text.id, text.variants[0]?.id ?? '', { activeSeconds: 12 }), NOW);
      expect(await deleteText(getDb(), me, text.id)).toEqual({ status: 'ok' });
    });
  });
});
