import { and, eq, exists, lt, not, notInArray, or, sql } from 'drizzle-orm';
import {
  AUDIO_MAX_BYTES,
  type AudioFileRejection,
  checkAudioFile,
  isValidDurationMs,
  isValidPeaks,
  type TextAudio,
  type VariantAudio,
} from '@/domain/audio';
import { newId } from '@/shared/lib/id';
import { audioFile, sentence, textTable, textVariant } from '../db/schema';
import { describeError, logEvent } from '../log';
import type { StorageAdapter } from '../storage/storage';
import { lockUser } from '../texts/lock';
import type { Executor } from '../texts/texts';

const STALE_PENDING_MS = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AudioRef = { id: string; storageKey: string };

export type StartUploadInput = { variantId: string; fileName: string; sizeBytes: number };
export type StartUploadResult =
  | {
      status: 'ok';
      audioFileId: string;
      upload: { url: string; headers: Record<string, string>; expiresAt: string };
    }
  | { status: 'not-found' }
  | { status: 'rejected'; reason: AudioFileRejection };

export type ConfirmUploadInput = { audioFileId: string; variantId: string; durationMs: number; peaks: number[] };
export type ConfirmUploadResult =
  | { status: 'ready'; audio: VariantAudio }
  // Variante, texto ou envio que já não existem; o arquivo é apagado.
  | { status: 'not-found' }
  // O arquivo ainda não está no storage: dá para repetir só a confirmação.
  | { status: 'file-missing' }
  // Tamanho ou tipo diferentes do assinado: o arquivo é apagado e o envio recomeça do zero.
  | { status: 'mismatch' }
  | { status: 'invalid' };

type AudioRow = typeof audioFile.$inferSelect;

function toVariantAudio(row: AudioRow): VariantAudio | null {
  if (row.status !== 'ready' || row.durationMs === null || row.peaks === null) return null;
  return { id: row.id, fileName: row.fileName, sizeBytes: row.sizeBytes, durationMs: row.durationMs, peaks: row.peaks };
}

async function ownsVariant(db: Executor, userId: string, variantId: string): Promise<boolean> {
  if (!UUID.test(variantId)) return false;
  const rows = await db
    .select({ id: textVariant.id })
    .from(textVariant)
    .innerJoin(textTable, eq(textTable.id, textVariant.textId))
    .where(and(eq(textVariant.id, variantId), eq(textTable.userId, userId)));
  return rows.length > 0;
}

// Tira o arquivo do storage e só então o registro: se o storage falhar, o registro fica e a limpeza do próximo envio
// tenta de novo (spec, "Arquivos sem dono"). Nunca lança: quem chama já gravou o que importava.
export async function removeAudioFiles(db: Executor, storage: StorageAdapter, refs: readonly AudioRef[]) {
  for (const ref of refs) {
    try {
      // biome-ignore lint/performance/noAwaitInLoops: um de cada vez; o registro só sai depois do arquivo
      await storage.delete(ref.storageKey);
      await db.delete(audioFile).where(eq(audioFile.id, ref.id));
    } catch {
      logEvent('warn', 'audio.remove_failed', { audioFileId: ref.id });
    }
  }
}

// Dentro da transação de quem apaga: os áudios ligados às variantes do texto, menos as que ficam.
export async function audioOfVariantsLeaving(
  db: Executor,
  textId: string,
  keptVariantIds: readonly string[] = [],
): Promise<AudioRef[]> {
  return db
    .select({ id: audioFile.id, storageKey: audioFile.storageKey })
    .from(textVariant)
    .innerJoin(audioFile, eq(audioFile.id, textVariant.audioFileId))
    .where(
      and(
        eq(textVariant.textId, textId),
        keptVariantIds.length > 0 ? notInArray(textVariant.id, [...keptVariantIds]) : undefined,
      ),
    );
}

// Pendentes há mais de 24 h e prontos sem variante, só do usuário.
export async function cleanupStaleAudio(db: Executor, storage: StorageAdapter, userId: string, now = new Date()) {
  const stale = await db
    .select({ id: audioFile.id, storageKey: audioFile.storageKey })
    .from(audioFile)
    .where(
      and(
        eq(audioFile.userId, userId),
        or(
          and(eq(audioFile.status, 'pending'), lt(audioFile.createdAt, new Date(now.getTime() - STALE_PENDING_MS))),
          and(
            eq(audioFile.status, 'ready'),
            not(exists(db.select({ one: sql`1` }).from(textVariant).where(eq(textVariant.audioFileId, audioFile.id)))),
          ),
        ),
      ),
    );
  await removeAudioFiles(db, storage, stale);
}

export async function startUpload(
  db: Executor,
  storage: StorageAdapter,
  userId: string,
  input: StartUploadInput,
): Promise<StartUploadResult> {
  if (!(await ownsVariant(db, userId, input.variantId))) return { status: 'not-found' };
  const check = checkAudioFile({ name: input.fileName, size: input.sizeBytes });
  if (!check.ok) return { status: 'rejected', reason: check.reason };
  try {
    await cleanupStaleAudio(db, storage, userId);
  } catch (error) {
    // Erro na limpeza não impede o envio.
    logEvent('warn', 'audio.cleanup_failed', describeError(error));
  }
  const id = newId();
  const key = `audio/${userId}/${id}.${check.extension}`;
  const signed = await storage.signUpload({ key, contentType: check.mimeType, sizeBytes: input.sizeBytes });
  await db.insert(audioFile).values({
    id,
    userId,
    storageKey: key,
    fileName: input.fileName,
    mimeType: check.mimeType,
    sizeBytes: input.sizeBytes,
  });
  return {
    status: 'ok',
    audioFileId: id,
    upload: { url: signed.url, headers: signed.headers, expiresAt: signed.expiresAt.toISOString() },
  };
}

async function findAudio(db: Executor, userId: string, id: string): Promise<AudioRow | undefined> {
  if (!UUID.test(id)) return undefined;
  const [row] = await db
    .select()
    .from(audioFile)
    .where(and(eq(audioFile.id, id), eq(audioFile.userId, userId)));
  return row;
}

async function linkedVariantAudioId(db: Executor, variantId: string): Promise<string | null> {
  const [row] = await db
    .select({ audioFileId: textVariant.audioFileId })
    .from(textVariant)
    .where(eq(textVariant.id, variantId));
  return row?.audioFileId ?? null;
}

// Repetir a confirmação de um áudio já ligado dá o mesmo resultado; pronto mas não ligado a esta variante (foi
// trocado, ou é de outra) não existe mais para quem confirma.
async function alreadyReady(db: Executor, row: AudioRow, variantId: string): Promise<ConfirmUploadResult> {
  const audio = toVariantAudio(row);
  if (audio !== null && (await linkedVariantAudioId(db, variantId)) === row.id) return { status: 'ready', audio };
  return { status: 'not-found' };
}

export async function confirmUpload(
  db: Executor,
  storage: StorageAdapter,
  userId: string,
  input: ConfirmUploadInput,
): Promise<ConfirmUploadResult> {
  if (!isValidDurationMs(input.durationMs) || !isValidPeaks(input.peaks)) return { status: 'invalid' };
  const row = await findAudio(db, userId, input.audioFileId);
  if (!row) return { status: 'not-found' };
  if (row.status === 'ready') return alreadyReady(db, row, input.variantId);
  if (!(await ownsVariant(db, userId, input.variantId))) {
    await removeAudioFiles(db, storage, [row]);
    return { status: 'not-found' };
  }

  // Fora da transação: a consulta ao storage é de rede e não pode segurar a trava do usuário.
  const stored = await storage.head(row.storageKey);
  if (stored === null) return { status: 'file-missing' };
  if (stored.sizeBytes !== row.sizeBytes || stored.contentType !== row.mimeType || stored.sizeBytes > AUDIO_MAX_BYTES) {
    await removeAudioFiles(db, storage, [row]);
    return { status: 'mismatch' };
  }

  let discard: AudioRef[] = [];
  let released: AudioRef[] = [];
  const result = await db.transaction(async (tx): Promise<ConfirmUploadResult> => {
    await lockUser(tx, userId);
    const [current] = await tx.select().from(audioFile).where(eq(audioFile.id, row.id)).for('update');
    if (!current) return { status: 'not-found' };
    if (current.status === 'ready') return alreadyReady(tx, current, input.variantId);
    if (!(await ownsVariant(tx, userId, input.variantId))) {
      discard = [{ id: current.id, storageKey: current.storageKey }];
      return { status: 'not-found' };
    }
    const [updated] = await tx
      .update(audioFile)
      .set({ status: 'ready', durationMs: input.durationMs, peaks: input.peaks })
      .where(eq(audioFile.id, current.id))
      .returning();
    if (!updated) throw new Error('audio_file sumiu durante a transação');
    const previousId = await linkedVariantAudioId(tx, input.variantId);
    await tx.update(textVariant).set({ audioFileId: updated.id }).where(eq(textVariant.id, input.variantId));
    // Os tempos eram do áudio anterior. Só chega aqui um áudio que de fato entra: repetir a confirmação sai antes.
    await tx.update(sentence).set({ startMs: null, endMs: null }).where(eq(sentence.variantId, input.variantId));
    if (previousId !== null && previousId !== updated.id) {
      released = await tx
        .select({ id: audioFile.id, storageKey: audioFile.storageKey })
        .from(audioFile)
        .where(eq(audioFile.id, previousId));
    }
    const audio = toVariantAudio(updated);
    if (!audio) throw new Error('audio_file pronto sem duração ou onda');
    return { status: 'ready', audio };
  });
  await removeAudioFiles(db, storage, [...discard, ...released]);
  return result;
}

// Os áudios prontos das variantes do texto (consulta própria da tela, fora do documento).
export async function readTextAudios(db: Executor, userId: string, textId: string): Promise<TextAudio[]> {
  if (!UUID.test(textId)) return [];
  const rows = await db
    .select({ variantId: textVariant.id, audio: audioFile })
    .from(textVariant)
    .innerJoin(textTable, eq(textTable.id, textVariant.textId))
    .innerJoin(audioFile, eq(audioFile.id, textVariant.audioFileId))
    .where(and(eq(textTable.id, textId), eq(textTable.userId, userId), eq(audioFile.userId, userId)))
    .orderBy(textVariant.position);
  return rows.flatMap(({ variantId, audio }) => {
    const ready = toVariantAudio(audio);
    return ready ? [{ ...ready, variantId }] : [];
  });
}
