import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { listen, sentence, tag, textTable, textTag, textVariant, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { recordListen } from '../study/listen';
import {
  archiveText,
  deleteText,
  listTexts,
  listUserTags,
  readText,
  saveText,
  searchTexts,
  unarchiveText,
} from './texts';
import { asInput, draft } from './texts.fixtures';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

describe('arquivar, desarquivar e apagar (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function save(userId: string, input: TextInput) {
    const result = await saveText(getDb(), userId, input);
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result.text;
  }
  const archivedOf = async (id: string) =>
    (await getDb().select({ at: textTable.archivedAt }).from(textTable).where(eq(textTable.id, id)))[0]?.at;

  describe('C-05: arquivar e desarquivar', () => {
    it('arquivar marca o texto, não muda a revisão e o tira da busca; desarquivar o devolve', async () => {
      const text = await save(me, draft({ title: 'Guardável' }));
      expect(await archiveText(getDb(), me, text.id)).toEqual({ status: 'ok' });
      expect(await archivedOf(text.id)).toBeInstanceOf(Date);
      expect((await readText(getDb(), me, text.id))?.revision).toBe(text.revision);
      expect((await listTexts(getDb(), me)).map((t) => t.archived)).toEqual([true]);
      expect(await searchTexts(getDb(), me, 'guardavel')).toEqual([]);

      expect(await unarchiveText(getDb(), me, text.id)).toEqual({ status: 'ok' });
      expect(await archivedOf(text.id)).toBeNull();
      expect((await readText(getDb(), me, text.id))?.revision).toBe(text.revision);
      expect(await searchTexts(getDb(), me, 'guardavel')).toEqual([text.id]);
    });

    it('repetir não dá erro e não muda nada (a data do primeiro arquivamento fica)', async () => {
      const text = await save(me, draft());
      await archiveText(getDb(), me, text.id);
      const first = await archivedOf(text.id);
      expect(await archiveText(getDb(), me, text.id)).toEqual({ status: 'ok' });
      expect(await archivedOf(text.id)).toEqual(first);
      await unarchiveText(getDb(), me, text.id);
      expect(await unarchiveText(getDb(), me, text.id)).toEqual({ status: 'ok' });
      expect(await archivedOf(text.id)).toBeNull();
    });

    it('não mexe no conteúdo nem na data de alteração', async () => {
      const text = await save(me, draft({ title: 'Mesmo', tags: ['a'] }));
      // A transação do teste congela o relógio: sem uma data antiga gravada antes, `now()` não se distinguiria dela.
      const old = new Date('2020-01-01T00:00:00.000Z');
      await getDb().update(textTable).set({ updatedAt: old }).where(eq(textTable.id, text.id));
      const before = (await getDb().select().from(textTable).where(eq(textTable.id, text.id)))[0];
      await archiveText(getDb(), me, text.id);
      await unarchiveText(getDb(), me, text.id);
      const after = (await getDb().select().from(textTable).where(eq(textTable.id, text.id)))[0];
      expect(after).toMatchObject({ title: 'Mesmo', revision: before?.revision });
      expect(after?.updatedAt).toEqual(old);
      expect((await readText(getDb(), me, text.id))?.tags).toEqual(['a']);
    });

    it('salvar um arquivado o mantém arquivado, com a revisão nova', async () => {
      const text = await save(me, draft({ title: 'Antes' }));
      await archiveText(getDb(), me, text.id);
      const saved = await save(me, asInput(text, { title: 'Depois' }));
      expect(saved).toMatchObject({ title: 'Depois', revision: text.revision + 1 });
      expect(await archivedOf(text.id)).toBeInstanceOf(Date);
    });

    it('texto inexistente, apagado, de outro usuário ou ID inválido respondem not-found', async () => {
      const theirs = await save(other, draft());
      expect(await archiveText(getDb(), me, newId())).toEqual({ status: 'not-found' });
      expect(await archiveText(getDb(), me, 'nao-e-uuid')).toEqual({ status: 'not-found' });
      expect(await unarchiveText(getDb(), me, newId())).toEqual({ status: 'not-found' });
      expect(await archiveText(getDb(), me, theirs.id)).toEqual({ status: 'not-found' });
      expect(await archivedOf(theirs.id)).toBeNull();
      const gone = await save(me, draft());
      await deleteText(getDb(), me, gone.id);
      expect(await archiveText(getDb(), me, gone.id)).toEqual({ status: 'not-found' });
      expect(await unarchiveText(getDb(), me, gone.id)).toEqual({ status: 'not-found' });
    });
  });

  describe('C-06: apagar', () => {
    it('remove texto, variantes, frases e vínculos; a tag sem uso some e a usada em outro fica', async () => {
      const doomed = await save(
        me,
        draft({
          tags: ['so-aqui', 'partilhada'],
          variants: [
            {
              label: 'A',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'a1', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
            {
              label: 'B',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'b1', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
          ],
        }),
      );
      const kept = await save(me, draft({ tags: ['partilhada'] }));
      const keptRows = {
        variants: (await getDb().select().from(textVariant).where(eq(textVariant.textId, kept.id))).length,
      };

      expect(await deleteText(getDb(), me, doomed.id)).toEqual({ status: 'ok' });
      expect(await readText(getDb(), me, doomed.id)).toBeNull();
      expect(await getDb().select().from(textVariant).where(eq(textVariant.textId, doomed.id))).toEqual([]);
      expect(await getDb().select().from(textTag).where(eq(textTag.textId, doomed.id))).toEqual([]);
      const sentences = await getDb().select({ original: sentence.original }).from(sentence);
      expect(sentences.map((s) => s.original)).not.toContain('a1');
      expect(sentences.map((s) => s.original)).not.toContain('b1');
      expect(sentences.length).toBe(3);
      expect(await listUserTags(getDb(), me)).toEqual(['partilhada']);
      expect(await readText(getDb(), me, kept.id)).toEqual(kept);
      expect(keptRows.variants).toBe(1);
    });

    it('apagar o único texto leva as tags dele; os de outro usuário ficam', async () => {
      const mine = await save(me, draft({ tags: ['x'] }));
      await save(other, draft({ tags: ['x'] }));
      await deleteText(getDb(), me, mine.id);
      expect(await listUserTags(getDb(), me)).toEqual([]);
      expect(await listUserTags(getDb(), other)).toEqual(['x']);
      expect((await getDb().select().from(tag)).length).toBe(1);
    });

    describe('C-15: texto com escuta não se apaga', () => {
      const hear = (textId: string, variantId: string | undefined) =>
        recordListen(getDb(), me, {
          id: newId(),
          userId: me,
          textId,
          variantId: variantId ?? newId(),
          listenedAt: new Date(Date.now() - 1000),
        });

      it('recusa com o motivo próprio e não apaga nada: texto, variantes, frases e tags ficam', async () => {
        const text = await save(me, draft({ tags: ['fica'] }));
        await hear(text.id, text.variants[0]?.id);
        expect(await deleteText(getDb(), me, text.id)).toEqual({ status: 'has_listens' });
        expect(await readText(getDb(), me, text.id)).toEqual(text);
        expect(await listUserTags(getDb(), me)).toEqual(['fica']);
        expect(await getDb().select().from(listen)).toHaveLength(1);
      });

      it('arquivado com escuta também recusa; sem escuta, o outro texto da conta apaga normalmente', async () => {
        const heard = await save(me, draft());
        const free = await save(me, draft());
        await hear(heard.id, heard.variants[0]?.id);
        await archiveText(getDb(), me, heard.id);
        expect(await deleteText(getDb(), me, heard.id)).toEqual({ status: 'has_listens' });
        expect(await deleteText(getDb(), me, free.id)).toEqual({ status: 'ok' });
        expect(await readText(getDb(), me, free.id)).toBeNull();
      });

      it('a escuta de outro texto não trava este', async () => {
        const heard = await save(me, draft());
        const free = await save(me, draft());
        await hear(heard.id, heard.variants[0]?.id);
        expect(await deleteText(getDb(), me, free.id)).toEqual({ status: 'ok' });
      });

      it('texto de outro usuário com escuta continua respondendo ok, sem revelar nada', async () => {
        const theirs = await save(other, draft());
        await recordListen(getDb(), other, {
          id: newId(),
          userId: other,
          textId: theirs.id,
          variantId: theirs.variants[0]?.id ?? '',
          listenedAt: new Date(Date.now() - 1000),
        });
        expect(await deleteText(getDb(), me, theirs.id)).toEqual({ status: 'ok' });
        expect(await readText(getDb(), other, theirs.id)).toEqual(theirs);
      });
    });

    it('apagar um arquivado funciona', async () => {
      const text = await save(me, draft());
      await archiveText(getDb(), me, text.id);
      await deleteText(getDb(), me, text.id);
      expect(await listTexts(getDb(), me)).toEqual([]);
    });

    it('o que já não existe responde ok, igual ao texto de outro usuário, que continua intacto', async () => {
      const theirs = await save(other, draft({ tags: ['t'] }));
      const mine = await save(me, draft());
      expect(await deleteText(getDb(), me, mine.id)).toEqual({ status: 'ok' });
      expect(await deleteText(getDb(), me, mine.id)).toEqual({ status: 'ok' });
      expect(await deleteText(getDb(), me, newId())).toEqual({ status: 'ok' });
      expect(await deleteText(getDb(), me, 'nao-e-uuid')).toEqual({ status: 'ok' });
      expect(await deleteText(getDb(), me, theirs.id)).toEqual({ status: 'ok' });
      expect(await readText(getDb(), other, theirs.id)).toEqual(theirs);
      expect(await listUserTags(getDb(), other)).toEqual(['t']);
    });

    it('depois de apagar, salvar com a revisão antiga responde not-found e não recria nada', async () => {
      const text = await save(me, draft());
      await deleteText(getDb(), me, text.id);
      expect(await saveText(getDb(), me, asInput(text, { title: 'Fantasma' }))).toEqual({ status: 'not-found' });
      expect(await listTexts(getDb(), me)).toEqual([]);
    });
  });

  describe('C-07: isolamento entre usuários', () => {
    it('um usuário não arquiva, desarquiva nem apaga texto de outro', async () => {
      const theirs = await save(other, draft({ title: 'Deles' }));
      await archiveText(getDb(), other, theirs.id);
      expect(await unarchiveText(getDb(), me, theirs.id)).toEqual({ status: 'not-found' });
      expect(await archivedOf(theirs.id)).toBeInstanceOf(Date);
      await deleteText(getDb(), me, theirs.id);
      expect(await readText(getDb(), other, theirs.id)).toMatchObject({ title: 'Deles' });
      expect(await searchTexts(getDb(), me, 'deles')).toEqual([]);
    });
  });
});
