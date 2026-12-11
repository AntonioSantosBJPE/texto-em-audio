import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { AUDIO_MAX_BYTES } from '@/domain/audio';
import { newId } from '@/shared/lib/id';
import { audioFile, textVariant, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { createMemoryStorage, type MemoryStorage } from '../storage/memory-storage';
import { deleteText, listTexts, saveText } from '../texts/texts';
import { asInput, draft } from '../texts/texts.fixtures';
import { cleanupStaleAudio, confirmUpload, readTextAudios, startUpload } from './audio';
import { PEAKS, uploadAudio } from './audio.fixtures';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

describe('áudio (banco)', () => {
  const getDb = useTestDb();
  let storage: MemoryStorage;
  let me: string;
  let other: string;
  beforeEach(async () => {
    storage = createMemoryStorage();
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function createText(userId: string, variants = 1) {
    const input = draft({
      variants: Array.from({ length: variants }, (_, index) => ({
        label: `V${index}`,
        fullTranslation: '',
        audioFileId: null,
        sentences: [{ original: 'One.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null }],
      })),
    });
    const result = await saveText(getDb(), userId, input, storage);
    if (result.status !== 'saved') throw new Error('salvar falhou');
    return result.text;
  }
  const records = async () => getDb().select().from(audioFile);
  const linked = async (variantId: string) =>
    (await getDb().select().from(textVariant).where(eq(textVariant.id, variantId)))[0]?.audioFileId ?? null;

  describe('C-03: confirmar', () => {
    it('grava, liga à variante e a leitura mostra nome, duração, tamanho e onda', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const { audioFileId, confirmed } = await uploadAudio(getDb(), storage, me, variantId, {
        name: 'Minha aula.mp3',
        size: 4321,
      });
      expect(confirmed).toEqual({
        status: 'ready',
        audio: { id: audioFileId, fileName: 'Minha aula.mp3', sizeBytes: 4321, durationMs: 8300, peaks: PEAKS },
      });
      expect(await linked(variantId)).toBe(audioFileId);
      expect(await readTextAudios(getDb(), me, text.id)).toEqual([
        { variantId, id: audioFileId, fileName: 'Minha aula.mp3', sizeBytes: 4321, durationMs: 8300, peaks: PEAKS },
      ]);
    });

    it('a URL assinada leva o tipo pela extensão, o tamanho informado e uma chave do usuário', async () => {
      const text = await createText(me);
      const started = await startUpload(getDb(), storage, me, {
        variantId: text.variants[0]?.id ?? '',
        fileName: 'a.M4A',
        sizeBytes: 777,
      });
      expect(started.status).toBe('ok');
      const [row] = await records();
      expect(row).toMatchObject({ status: 'pending', mimeType: 'audio/mp4', sizeBytes: 777, fileName: 'a.M4A' });
      expect(row?.storageKey).toMatch(new RegExp(`^audio/${me}/[0-9a-f-]{36}\\.m4a$`));
      expect(storage.signed.get(row?.storageKey ?? '')).toMatchObject({ contentType: 'audio/mp4', sizeBytes: 777 });
    });

    it('trocar solta o antigo: o arquivo e o registro saem, e só o novo fica ligado', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const first = await uploadAudio(getDb(), storage, me, variantId);
      const second = await uploadAudio(getDb(), storage, me, variantId, { name: 'nova.m4a' });
      expect(second.confirmed.status).toBe('ready');
      expect(await linked(variantId)).toBe(second.audioFileId);
      expect((await records()).map((row) => row.id)).toEqual([second.audioFileId]);
      expect(storage.objects.has(first.key)).toBe(false);
      expect(storage.objects.has(second.key)).toBe(true);
    });

    it('enquanto o novo não é confirmado, o antigo continua valendo', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const first = await uploadAudio(getDb(), storage, me, variantId);
      await startUpload(getDb(), storage, me, { variantId, fileName: 'novo.mp3', sizeBytes: 10 });
      expect(await linked(variantId)).toBe(first.audioFileId);
      expect(storage.objects.has(first.key)).toBe(true);
    });

    it('tamanho diferente do assinado não grava: o arquivo é apagado e nada fica ligado', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const started = await startUpload(getDb(), storage, me, { variantId, fileName: 'a.mp3', sizeBytes: 1000 });
      if (started.status !== 'ok') throw new Error('start');
      const [row] = await records();
      storage.upload(row?.storageKey ?? '', { sizeBytes: 999, contentType: 'audio/mpeg' });
      const result = await confirmUpload(getDb(), storage, me, {
        audioFileId: started.audioFileId,
        variantId,
        durationMs: 1000,
        peaks: PEAKS,
      });
      expect(result).toEqual({ status: 'mismatch' });
      expect(storage.objects.size).toBe(0);
      expect(await records()).toEqual([]);
      expect(await linked(variantId)).toBeNull();
    });

    it('tipo diferente do assinado não grava', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const started = await startUpload(getDb(), storage, me, { variantId, fileName: 'a.mp3', sizeBytes: 1000 });
      if (started.status !== 'ok') throw new Error('start');
      const [row] = await records();
      storage.upload(row?.storageKey ?? '', { sizeBytes: 1000, contentType: 'audio/mp4' });
      const result = await confirmUpload(getDb(), storage, me, {
        audioFileId: started.audioFileId,
        variantId,
        durationMs: 1000,
        peaks: PEAKS,
      });
      expect(result).toEqual({ status: 'mismatch' });
      expect(storage.objects.size).toBe(0);
      expect(await linked(variantId)).toBeNull();
    });

    it('arquivo ausente não grava e deixa repetir só a confirmação', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const started = await startUpload(getDb(), storage, me, { variantId, fileName: 'a.mp3', sizeBytes: 1000 });
      if (started.status !== 'ok') throw new Error('start');
      const input = { audioFileId: started.audioFileId, variantId, durationMs: 1000, peaks: PEAKS };
      expect(await confirmUpload(getDb(), storage, me, input)).toEqual({ status: 'file-missing' });
      expect(await linked(variantId)).toBeNull();
      expect((await records())[0]?.status).toBe('pending');
      const [row] = await records();
      storage.upload(row?.storageKey ?? '', { sizeBytes: 1000, contentType: 'audio/mpeg' });
      expect((await confirmUpload(getDb(), storage, me, input)).status).toBe('ready');
    });

    it('confirmar duas vezes dá o mesmo resultado, sem apagar o arquivo nem duplicar', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const first = await uploadAudio(getDb(), storage, me, variantId);
      const again = await confirmUpload(getDb(), storage, me, {
        audioFileId: first.audioFileId,
        variantId,
        durationMs: 8300,
        peaks: PEAKS,
      });
      expect(again).toEqual(first.confirmed);
      expect(storage.objects.has(first.key)).toBe(true);
      expect(await records()).toHaveLength(1);
    });

    it('repetir a confirmação do áudio X depois que a variante trocou para Y: não existe mais, e Y segue ligado', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const x = await uploadAudio(getDb(), storage, me, variantId, { name: 'x.mp3' });
      // Com o storage fora na troca, o X fica pronto no banco, sem variante (o caso em que só o vínculo o descarta).
      storage.onDelete = () => {
        throw new Error('storage fora do ar');
      };
      const y = await uploadAudio(getDb(), storage, me, variantId, { name: 'y.mp3' });
      storage.onDelete = undefined;
      expect((await records()).find((row) => row.id === x.audioFileId)?.status).toBe('ready');
      const again = await confirmUpload(getDb(), storage, me, {
        audioFileId: x.audioFileId,
        variantId,
        durationMs: 8300,
        peaks: PEAKS,
      });
      expect(again).toEqual({ status: 'not-found' });
      expect(await linked(variantId)).toBe(y.audioFileId);
      expect(storage.objects.has(y.key)).toBe(true);
    });

    it('confirmar o áudio ligado à variante A passando a variante B: não existe, e nada muda', async () => {
      const text = await createText(me, 2);
      const a = text.variants[0]?.id ?? '';
      const b = text.variants[1]?.id ?? '';
      const first = await uploadAudio(getDb(), storage, me, a);
      const other = await confirmUpload(getDb(), storage, me, {
        audioFileId: first.audioFileId,
        variantId: b,
        durationMs: 8300,
        peaks: PEAKS,
      });
      expect(other).toEqual({ status: 'not-found' });
      expect(await linked(a)).toBe(first.audioFileId);
      expect(await linked(b)).toBeNull();
      expect(storage.objects.has(first.key)).toBe(true);
    });

    it('variante apagada durante o envio: não existe mais e o arquivo é apagado', async () => {
      const text = await createText(me, 2);
      const variantId = text.variants[1]?.id ?? '';
      const started = await startUpload(getDb(), storage, me, { variantId, fileName: 'a.mp3', sizeBytes: 1000 });
      if (started.status !== 'ok') throw new Error('start');
      const [row] = await records();
      storage.upload(row?.storageKey ?? '', { sizeBytes: 1000, contentType: 'audio/mpeg' });
      await saveText(getDb(), me, asInput(text, { variants: asInput(text).variants.slice(0, 1) }), storage);
      const result = await confirmUpload(getDb(), storage, me, {
        audioFileId: started.audioFileId,
        variantId,
        durationMs: 1000,
        peaks: PEAKS,
      });
      expect(result).toEqual({ status: 'not-found' });
      expect(storage.objects.size).toBe(0);
      expect(await records()).toEqual([]);
    });

    it('texto apagado durante o envio: não existe mais e o arquivo é apagado', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const started = await startUpload(getDb(), storage, me, { variantId, fileName: 'a.mp3', sizeBytes: 1000 });
      if (started.status !== 'ok') throw new Error('start');
      const [row] = await records();
      storage.upload(row?.storageKey ?? '', { sizeBytes: 1000, contentType: 'audio/mpeg' });
      await deleteText(getDb(), me, text.id, storage);
      const result = await confirmUpload(getDb(), storage, me, {
        audioFileId: started.audioFileId,
        variantId,
        durationMs: 1000,
        peaks: PEAKS,
      });
      expect(result).toEqual({ status: 'not-found' });
      expect(storage.objects.size).toBe(0);
    });
  });

  describe('C-04: dono e limites', () => {
    it('não inicia envio na variante de outro usuário nem em variante que não existe', async () => {
      const theirs = await createText(other);
      const file = { fileName: 'a.mp3', sizeBytes: 10 };
      expect(await startUpload(getDb(), storage, me, { variantId: theirs.variants[0]?.id ?? '', ...file })).toEqual({
        status: 'not-found',
      });
      expect(await startUpload(getDb(), storage, me, { variantId: newId(), ...file })).toEqual({ status: 'not-found' });
      expect(await startUpload(getDb(), storage, me, { variantId: 'x', ...file })).toEqual({ status: 'not-found' });
      expect(await records()).toEqual([]);
      expect(storage.signed.size).toBe(0);
    });

    it('não confirma o áudio de outro usuário, nem o seu na variante de outro', async () => {
      const mine = await createText(me);
      const theirs = await createText(other);
      const mineVariant = mine.variants[0]?.id ?? '';
      const theirVariant = theirs.variants[0]?.id ?? '';
      const started = await startUpload(getDb(), storage, me, {
        variantId: mineVariant,
        fileName: 'a.mp3',
        sizeBytes: 5,
      });
      if (started.status !== 'ok') throw new Error('start');
      const [row] = await records();
      storage.upload(row?.storageKey ?? '', { sizeBytes: 5, contentType: 'audio/mpeg' });
      const input = { audioFileId: started.audioFileId, durationMs: 1000, peaks: PEAKS };
      // O dono do registro é outro: o envio não existe para quem pede.
      expect(await confirmUpload(getDb(), storage, other, { ...input, variantId: theirVariant })).toEqual({
        status: 'not-found',
      });
      expect(await linked(theirVariant)).toBeNull();
      // O registro é meu, a variante não.
      expect(await confirmUpload(getDb(), storage, me, { ...input, variantId: theirVariant })).toEqual({
        status: 'not-found',
      });
      expect(await linked(theirVariant)).toBeNull();
      expect(await readTextAudios(getDb(), other, theirs.id)).toEqual([]);
    });

    it('a leitura dos áudios só mostra os do dono do texto', async () => {
      const mine = await createText(me);
      await uploadAudio(getDb(), storage, me, mine.variants[0]?.id ?? '');
      expect(await readTextAudios(getDb(), me, mine.id)).toHaveLength(1);
      expect(await readTextAudios(getDb(), other, mine.id)).toEqual([]);
      expect(await readTextAudios(getDb(), me, 'nao-e-uuid')).toEqual([]);
    });

    it('recusa duração e onda fora do limite, sem tocar no envio', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const started = await startUpload(getDb(), storage, me, { variantId, fileName: 'a.mp3', sizeBytes: 5 });
      if (started.status !== 'ok') throw new Error('start');
      const base = { audioFileId: started.audioFileId, variantId, durationMs: 1000, peaks: PEAKS };
      for (const bad of [
        { durationMs: 0 },
        { durationMs: 1.5 },
        { durationMs: 25 * 60 * 60 * 1000 },
        { peaks: PEAKS.slice(1) },
        { peaks: [...PEAKS.slice(1), 101] },
        { peaks: [...PEAKS.slice(1), -1] },
      ]) {
        // biome-ignore lint/performance/noAwaitInLoops: mesma conexão, uma de cada vez
        expect(await confirmUpload(getDb(), storage, me, { ...base, ...bad })).toEqual({ status: 'invalid' });
      }
      expect(await linked(variantId)).toBeNull();
      expect((await records())[0]?.status).toBe('pending');
    });

    it('recusa nome, tamanho e extensão fora do limite ao iniciar, sem criar registro', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const start = (fileName: string, sizeBytes: number) =>
        startUpload(getDb(), storage, me, { variantId, fileName, sizeBytes });
      expect(await start('a.wav', 10)).toEqual({ status: 'rejected', reason: 'format' });
      expect(await start('a.mp3', AUDIO_MAX_BYTES + 1)).toEqual({ status: 'rejected', reason: 'size' });
      expect(await start('a.mp3', 0)).toEqual({ status: 'rejected', reason: 'empty' });
      expect(await start(`${'a'.repeat(260)}.mp3`, 10)).toEqual({ status: 'rejected', reason: 'name' });
      expect(await start('a.mp3', AUDIO_MAX_BYTES)).toMatchObject({ status: 'ok' });
      expect(await records()).toHaveLength(1);
    });

    it('o banco também barra tamanho, nome e duração fora do limite', async () => {
      const row = { userId: me, fileName: 'a.mp3', mimeType: 'audio/mpeg', sizeBytes: 10 };
      // Cada tentativa num savepoint: a que o banco recusa desfaz só a si mesma.
      const insert = (over: object) =>
        getDb().transaction((tx) =>
          tx.insert(audioFile).values({ id: newId(), storageKey: `k-${newId()}`, ...row, ...over }),
        );
      await expect(insert({ sizeBytes: AUDIO_MAX_BYTES + 1 })).rejects.toThrow();
      await expect(insert({ fileName: '' })).rejects.toThrow();
      await expect(insert({ fileName: 'a'.repeat(256) })).rejects.toThrow();
      await expect(insert({ durationMs: 0 })).rejects.toThrow();
      await expect(insert({ status: 'ready' })).rejects.toThrow();
      await expect(insert({ status: 'ready', durationMs: 10, peaks: PEAKS })).resolves.toBeDefined();
    });
  });
  describe('C-05: arquivos que perdem o dono', () => {
    it('apagar a variante ao salvar remove o arquivo e o registro; salvar o texto sem tirar a variante mantém o áudio', async () => {
      const text = await createText(me, 2);
      const keep = text.variants[0]?.id ?? '';
      const drop = text.variants[1]?.id ?? '';
      const kept = await uploadAudio(getDb(), storage, me, keep);
      const dropped = await uploadAudio(getDb(), storage, me, drop);
      // Salvar mexendo no texto e nas frases não toca no áudio.
      const edited = await saveText(getDb(), me, asInput(text, { title: 'Outro título' }), storage);
      if (edited.status !== 'saved') throw new Error('salvar');
      expect(await linked(keep)).toBe(kept.audioFileId);
      expect(await linked(drop)).toBe(dropped.audioFileId);
      expect(storage.deleted).toEqual([]);
      const removed = await saveText(
        getDb(),
        me,
        asInput(edited.text, { variants: asInput(edited.text).variants.slice(0, 1) }),
        storage,
      );
      expect(removed.status).toBe('saved');
      expect(storage.deleted).toEqual([dropped.key]);
      expect((await records()).map((row) => row.id)).toEqual([kept.audioFileId]);
      expect(await linked(keep)).toBe(kept.audioFileId);
    });

    it('apagar o texto remove todos os arquivos e registros dele, e só dele', async () => {
      const text = await createText(me, 2);
      const first = await uploadAudio(getDb(), storage, me, text.variants[0]?.id ?? '');
      const second = await uploadAudio(getDb(), storage, me, text.variants[1]?.id ?? '');
      const mine = [first, second];
      const theirs = await createText(other);
      const theirAudio = await uploadAudio(getDb(), storage, other, theirs.variants[0]?.id ?? '');
      await deleteText(getDb(), me, text.id, storage);
      expect([...storage.deleted].sort()).toEqual(mine.map((item) => item.key).sort());
      expect((await records()).map((row) => row.id)).toEqual([theirAudio.audioFileId]);
      expect(storage.objects.has(theirAudio.key)).toBe(true);
    });

    it('com o storage fora, apagar o texto vale; o registro fica e o envio seguinte limpa', async () => {
      const text = await createText(me);
      const old = await uploadAudio(getDb(), storage, me, text.variants[0]?.id ?? '');
      storage.onDelete = () => {
        throw new Error('storage fora do ar');
      };
      expect(await deleteText(getDb(), me, text.id, storage)).toEqual({ status: 'ok' });
      expect(await listTexts(getDb(), me)).toEqual([]);
      expect((await records()).map((row) => row.id)).toEqual([old.audioFileId]);
      expect(storage.objects.has(old.key)).toBe(true);

      storage.onDelete = undefined;
      const next = await createText(me);
      await uploadAudio(getDb(), storage, me, next.variants[0]?.id ?? '');
      expect(storage.objects.has(old.key)).toBe(false);
      expect((await records()).map((row) => row.id)).not.toContain(old.audioFileId);
    });

    it('com o storage fora, trocar o áudio vale e o antigo sobra para a limpeza', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const first = await uploadAudio(getDb(), storage, me, variantId);
      storage.onDelete = () => {
        throw new Error('storage fora do ar');
      };
      const second = await uploadAudio(getDb(), storage, me, variantId);
      expect(second.confirmed.status).toBe('ready');
      expect(await linked(variantId)).toBe(second.audioFileId);
      expect(storage.objects.has(first.key)).toBe(true);
      expect((await records()).map((row) => row.id).sort()).toEqual([first.audioFileId, second.audioFileId].sort());
      storage.onDelete = undefined;
      await startUpload(getDb(), storage, me, { variantId, fileName: 'c.mp3', sizeBytes: 10 });
      expect(storage.objects.has(first.key)).toBe(false);
      expect(await linked(variantId)).toBe(second.audioFileId);
    });

    it('a lista mostra o motivo do incompleto: frases antes de áudio, e some com o áudio', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      expect((await listTexts(getDb(), me))[0]?.incompleteReason).toBe('audio');
      await uploadAudio(getDb(), storage, me, variantId);
      // Com áudio e sem tempos, falta a marcação.
      expect((await listTexts(getDb(), me))[0]?.incompleteReason).toBe('marking');
      const empty = await saveText(
        getDb(),
        me,
        draft({ title: 'Vazio', variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: [] }] }),
        storage,
      );
      if (empty.status !== 'saved') throw new Error('salvar');
      const reasons = Object.fromEntries((await listTexts(getDb(), me)).map((t) => [t.title, t.incompleteReason]));
      expect(reasons).toEqual({ Título: 'marking', Vazio: 'sentences' });
    });
  });

  describe('C-05 (1.5): tempos e troca de áudio', () => {
    const ONE: [number, number][] = [[0, 900]];
    // Texto de duas variantes com uma frase cada, as duas com áudio e tempos gravados.
    async function markedText() {
      const text = await createText(me, 2);
      const audios: { audioFileId: string }[] = [];
      for (const variant of text.variants) {
        // biome-ignore lint/performance/noAwaitInLoops: o teste usa uma conexão só
        audios.push(await uploadAudio(getDb(), storage, me, variant.id));
      }
      const input = asInput(text);
      input.variants.forEach((variant, index) => {
        variant.audioFileId = audios[index]?.audioFileId ?? null;
        variant.sentences = variant.sentences.map((item) => ({
          ...item,
          startMs: ONE[0]?.[0] ?? 0,
          endMs: ONE[0]?.[1] ?? 0,
        }));
      });
      const saved = await saveText(getDb(), me, input, storage);
      if (saved.status !== 'saved') throw new Error(`salvar: ${saved.status}`);
      return { text: saved.text, audios: audios.map((audio) => audio.audioFileId) };
    }
    const timesByVariant = async (textId: string) => {
      const doc = await readTextDoc(textId);
      return doc.variants.map((variant) => variant.sentences.map((item) => [item.startMs, item.endMs]));
    };
    async function readTextDoc(textId: string) {
      const { readText } = await import('../texts/texts');
      const doc = await readText(getDb(), me, textId);
      if (!doc) throw new Error('texto sumiu');
      return doc;
    }

    it('confirmar um áudio novo apaga os tempos só daquela variante', async () => {
      const { text } = await markedText();
      expect(await timesByVariant(text.id)).toEqual([[[0, 900]], [[0, 900]]]);
      await uploadAudio(getDb(), storage, me, text.variants[0]?.id ?? '');
      expect(await timesByVariant(text.id)).toEqual([[[null, null]], [[0, 900]]]);
    });

    it('falhar a confirmação não apaga os tempos', async () => {
      const { text } = await markedText();
      const variantId = text.variants[0]?.id ?? '';
      const started = await startUpload(getDb(), storage, me, { variantId, fileName: 'b.mp3', sizeBytes: 1000 });
      if (started.status !== 'ok') throw new Error('start');
      // Sem o arquivo no storage.
      const missing = await confirmUpload(getDb(), storage, me, {
        audioFileId: started.audioFileId,
        variantId,
        durationMs: 1000,
        peaks: PEAKS,
      });
      expect(missing.status).toBe('file-missing');
      expect(await timesByVariant(text.id)).toEqual([[[0, 900]], [[0, 900]]]);
      // Duração inválida.
      const invalid = await confirmUpload(getDb(), storage, me, {
        audioFileId: started.audioFileId,
        variantId,
        durationMs: -1,
        peaks: PEAKS,
      });
      expect(invalid.status).toBe('invalid');
      expect(await timesByVariant(text.id)).toEqual([[[0, 900]], [[0, 900]]]);
    });

    it('repetir a confirmação já feita não apaga a marcação feita depois dela', async () => {
      const { text } = await markedText();
      const variantId = text.variants[0]?.id ?? '';
      const upload = await uploadAudio(getDb(), storage, me, variantId);
      // Marca de novo sobre o áudio novo e salva.
      const current = await readTextDoc(text.id);
      const input = asInput(current);
      const [variant] = input.variants;
      if (!variant) throw new Error('sem variante');
      variant.audioFileId = upload.audioFileId;
      variant.sentences = variant.sentences.map((item) => ({ ...item, startMs: 100, endMs: 700 }));
      expect((await saveText(getDb(), me, input, storage)).status).toBe('saved');
      const again = await confirmUpload(getDb(), storage, me, {
        audioFileId: upload.audioFileId,
        variantId,
        durationMs: 8300,
        peaks: PEAKS,
      });
      expect(again.status).toBe('ready');
      expect((await timesByVariant(text.id))[0]).toEqual([[100, 700]]);
    });

    it('salvar com o áudio antigo grava o resto, descarta só os tempos daquela variante e diz qual', async () => {
      const { text, audios } = await markedText();
      const input = asInput(text, { title: 'Título novo' });
      // Em outra aba o áudio da primeira variante foi trocado.
      await uploadAudio(getDb(), storage, me, text.variants[0]?.id ?? '');
      expect(input.variants.map((variant) => variant.audioFileId)).toEqual(audios);
      const result = await saveText(getDb(), me, input, storage);
      if (result.status !== 'saved') throw new Error(result.status);
      expect(result.timingsDiscarded).toEqual([text.variants[0]?.id]);
      expect(result.text.title).toBe('Título novo');
      expect(
        result.text.variants.map((variant) => variant.sentences.map((item) => [item.startMs, item.endMs])),
      ).toEqual([[[null, null]], [[0, 900]]]);
      expect(result.text.variants[0]?.audioFileId).not.toBe(audios[0]);
    });
  });

  describe('C-06: limpeza', () => {
    const HOUR = 3_600_000;

    it('apaga pendente de mais de 24 h e pronto sem variante; mantém pendente recente, áudio em uso e os de outro', async () => {
      const text = await createText(me, 2);
      const theirs = await createText(other);
      const inUse = await uploadAudio(getDb(), storage, me, text.variants[0]?.id ?? '');
      const orphan = await uploadAudio(getDb(), storage, me, text.variants[1]?.id ?? '');
      await getDb()
        .update(textVariant)
        .set({ audioFileId: null })
        .where(eq(textVariant.id, text.variants[1]?.id ?? ''));
      // Direto no banco: `startUpload` já limparia os velhos do próprio usuário antes de o teste chamar a limpeza.
      const pending = async (age: number, userId: string) => {
        const id = newId();
        const storageKey = `audio/${userId}/${id}.mp3`;
        await getDb()
          .insert(audioFile)
          .values({
            id,
            userId,
            storageKey,
            fileName: 'p.mp3',
            mimeType: 'audio/mpeg',
            sizeBytes: 10,
            createdAt: new Date(Date.now() - age),
          });
        storage.upload(storageKey, { sizeBytes: 10, contentType: 'audio/mpeg' });
        return { id, storageKey };
      };
      const old = await pending(25 * HOUR, me);
      const recent = await pending(23 * HOUR, me);
      const theirReadyOrphan = await uploadAudio(getDb(), storage, other, theirs.variants[0]?.id ?? '');
      await getDb()
        .update(textVariant)
        .set({ audioFileId: null })
        .where(eq(textVariant.id, theirs.variants[0]?.id ?? ''));
      // Depois do envio do outro usuário, que limparia o dele.
      const theirOld = await pending(48 * HOUR, other);

      await cleanupStaleAudio(getDb(), storage, me);

      const left = (await records()).map((row) => row.id).sort();
      expect(left).toEqual([inUse.audioFileId, recent.id, theirOld.id, theirReadyOrphan.audioFileId].sort());
      expect(storage.objects.has(old.storageKey)).toBe(false);
      expect(storage.objects.has(recent.storageKey)).toBe(true);
      expect(storage.objects.has(theirOld.storageKey)).toBe(true);
      expect(storage.objects.has(orphan.key)).toBe(false);
      expect(storage.objects.has(inUse.key)).toBe(true);
      expect(storage.objects.has(theirReadyOrphan.key)).toBe(true);
    });

    it('o registro só sai depois do arquivo: se o storage falha, ele fica; um erro na limpeza não impede o envio', async () => {
      const text = await createText(me);
      const variantId = text.variants[0]?.id ?? '';
      const orphan = await uploadAudio(getDb(), storage, me, variantId);
      await getDb().update(textVariant).set({ audioFileId: null }).where(eq(textVariant.id, variantId));
      storage.onDelete = () => {
        throw new Error('storage fora do ar');
      };
      const started = await startUpload(getDb(), storage, me, { variantId, fileName: 'n.mp3', sizeBytes: 10 });
      expect(started.status).toBe('ok');
      expect((await records()).map((row) => row.id)).toContain(orphan.audioFileId);
      expect(storage.objects.has(orphan.key)).toBe(true);
    });
  });
});
