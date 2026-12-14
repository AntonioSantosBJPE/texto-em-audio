import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { uploadAudio } from '../audio/audio.fixtures';
import { audioFile, sentence, textTable, textVariant, user, userSettings } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { createMemoryStorage } from '../storage/memory-storage';
import { archiveText, deleteText, saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { readStudyText } from './study';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

const NOT_FOUND = { status: 'not-found' };

describe('leitura do texto para estudar (banco)', () => {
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

  describe('C-02: o que a leitura devolve', () => {
    it('a velocidade do Praticar vem de Ajustes e, sem linha, é 1×; a de outra conta não vaza', async () => {
      const text = await save(me, draft({ title: 'Velocidade' }));
      const rate = async () => {
        const result = await readStudyText(getDb(), me, text.id);
        if (result.status !== 'found') throw new Error('esperava found');
        return result.text.defaultPlaybackRate;
      };
      expect(await rate()).toBe(1);
      await getDb().insert(userSettings).values({ userId: other, defaultPlaybackRate: 1.25 });
      expect(await rate()).toBe(1);
      await getDb().insert(userSettings).values({ userId: me, defaultPlaybackRate: 0.75 });
      expect(await rate()).toBe(0.75);
    });

    it('frases na ordem, notas, fase, tags, idiomas e a duração do áudio de cada variante', async () => {
      const second = draft().variants[0];
      if (!second) throw new Error('sem variante');
      const text = await save(
        me,
        draft({
          title: 'Padaria',
          sourceUrl: 'https://exemplo.com/a',
          notes: '## Nota\n\n- um',
          tags: ['b', 'a'],
          variants: [
            {
              audioFileId: null,
              label: 'Lenta',
              fullTranslation: '',
              sentences: [
                {
                  original: 'Primeira.',
                  endsParagraph: false,
                  translation: 'First.',
                  note: 'n1',
                  startMs: null,
                  endMs: null,
                },
                { original: 'Segunda.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
                { original: 'Terceira.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
            { ...second, label: 'Rápida' },
          ],
        }),
      );
      const slow = text.variants[0];
      const { audioFileId } = await uploadAudio(getDb(), createMemoryStorage(), me, slow?.id ?? '');
      // Tempos gravados direto: a leitura só os repassa.
      const rows = await getDb()
        .select()
        .from(sentence)
        .where(eq(sentence.variantId, slow?.id ?? ''));
      const first = rows.find((row) => row.original === 'Primeira.');
      await getDb()
        .update(sentence)
        .set({ startMs: 100, endMs: 900 })
        .where(eq(sentence.id, first?.id ?? ''));
      await getDb().update(textTable).set({ phase: 'practicing' }).where(eq(textTable.id, text.id));

      const result = await readStudyText(getDb(), me, text.id);
      if (result.status !== 'found') throw new Error('esperava found');
      expect(result.text).toMatchObject({
        id: text.id,
        number: text.number,
        title: 'Padaria',
        sourceUrl: 'https://exemplo.com/a',
        language: 'en',
        translationLanguage: 'pt-BR',
        phase: 'practicing',
        notes: '## Nota\n\n- um',
        tags: ['b', 'a'],
        archived: false,
      });
      expect(result.text.variants.map((variant) => variant.label)).toEqual(['Lenta', 'Rápida']);
      const [slowRead, fastRead] = result.text.variants;
      expect(slowRead?.sentences.map((item) => item.original)).toEqual(['Primeira.', 'Segunda.', 'Terceira.']);
      expect(slowRead?.sentences[0]).toMatchObject({
        translation: 'First.',
        note: 'n1',
        startMs: 100,
        endMs: 900,
        endsParagraph: false,
      });
      expect(slowRead?.sentences[2]?.endsParagraph).toBe(true);
      expect(slowRead).toMatchObject({ audioFileId, audioDurationMs: 8300 });
      expect(fastRead).toMatchObject({ audioFileId: null, audioDurationMs: null });
    });

    it('texto arquivado também vem, dizendo que está arquivado', async () => {
      const text = await save(me, draft({ title: 'Guardado' }));
      await archiveText(getDb(), me, text.id);
      const result = await readStudyText(getDb(), me, text.id);
      expect(result.status).toBe('found');
      if (result.status === 'found') {
        expect(result.text.archived).toBe(true);
        expect(result.text.variants[0]?.sentences).toHaveLength(3);
      }
    });

    it('áudio ainda pendente não conta: sem id e sem duração', async () => {
      const text = await save(me, draft());
      const variantId = text.variants[0]?.id ?? '';
      const audioId = newId();
      await getDb()
        .insert(audioFile)
        .values({
          id: audioId,
          userId: me,
          storageKey: `audio/${me}/${audioId}.mp3`,
          fileName: 'a.mp3',
          mimeType: 'audio/mpeg',
          sizeBytes: 10,
        });
      await getDb().update(textVariant).set({ audioFileId: audioId }).where(eq(textVariant.id, variantId));
      const result = await readStudyText(getDb(), me, text.id);
      if (result.status !== 'found') throw new Error('esperava found');
      expect(result.text.variants[0]).toMatchObject({ audioFileId: null, audioDurationMs: null });
    });

    it('áudio de outro usuário ligado à variante não vaza', async () => {
      const text = await save(me, draft());
      const theirs = await save(other, draft({ title: 'Do outro' }));
      const { audioFileId } = await uploadAudio(getDb(), createMemoryStorage(), other, theirs.variants[0]?.id ?? '');
      await getDb()
        .update(textVariant)
        .set({ audioFileId })
        .where(eq(textVariant.id, text.variants[0]?.id ?? ''));
      const result = await readStudyText(getDb(), me, text.id);
      if (result.status !== 'found') throw new Error('esperava found');
      expect(result.text.variants[0]).toMatchObject({ audioFileId: null, audioDurationMs: null });
    });
  });

  describe('C-03: não encontrado, sem dado nenhum', () => {
    it('texto de outro usuário dá o mesmo resultado de um id que não existe', async () => {
      const theirs = await save(other, draft({ title: 'Segredo', notes: 'privado' }));
      const result = await readStudyText(getDb(), me, theirs.id);
      expect(result).toEqual(NOT_FOUND);
      expect(JSON.stringify(result)).not.toContain('Segredo');
      expect(await readStudyText(getDb(), me, newId())).toEqual(result);
      // O dono ainda lê o seu.
      expect((await readStudyText(getDb(), other, theirs.id)).status).toBe('found');
    });

    it('o id em maiúsculas de um texto alheio também não abre', async () => {
      const theirs = await save(other, draft());
      expect(await readStudyText(getDb(), me, theirs.id.toUpperCase())).toEqual(NOT_FOUND);
    });

    it('texto apagado', async () => {
      const text = await save(me, draft());
      expect((await readStudyText(getDb(), me, text.id)).status).toBe('found');
      expect(await deleteText(getDb(), me, text.id)).toEqual({ status: 'ok' });
      expect(await readStudyText(getDb(), me, text.id)).toEqual(NOT_FOUND);
    });

    it.each(['', 'abc', '123', "' or 1=1 --", '0000', 'x'.repeat(200), '00000000-0000-0000-0000-00000000000g'])(
      'id malformado (%#)',
      async (id) => {
        await save(me, draft());
        expect(await readStudyText(getDb(), me, id)).toEqual(NOT_FOUND);
      },
    );
  });
});
