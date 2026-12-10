import { eq } from 'drizzle-orm';
import { AUDIO_PEAKS_COUNT } from '@/domain/audio';
import { audioFile } from '../db/schema';
import type { MemoryStorage } from '../storage/memory-storage';
import type { Executor } from '../texts/texts';
import { type ConfirmUploadResult, confirmUpload, startUpload } from './audio';

export const PEAKS = Array.from({ length: AUDIO_PEAKS_COUNT }, (_, index) => index % 101);

// Faz o envio inteiro como o navegador faria: pede a URL, "envia" o arquivo ao storage e confirma.
export async function uploadAudio(
  db: Executor,
  storage: MemoryStorage,
  userId: string,
  variantId: string,
  file: { name?: string; size?: number } = {},
): Promise<{ audioFileId: string; key: string; confirmed: ConfirmUploadResult }> {
  const started = await startUpload(db, storage, userId, {
    variantId,
    fileName: file.name ?? 'aula.mp3',
    sizeBytes: file.size ?? 1000,
  });
  if (started.status !== 'ok') throw new Error(`esperava ok, veio ${started.status}`);
  const [row] = await db.select().from(audioFile).where(eq(audioFile.id, started.audioFileId));
  if (!row) throw new Error('registro pendente não foi criado');
  storage.upload(row.storageKey, { sizeBytes: row.sizeBytes, contentType: row.mimeType });
  const confirmed = await confirmUpload(db, storage, userId, {
    audioFileId: started.audioFileId,
    variantId,
    durationMs: 8300,
    peaks: PEAKS,
  });
  return { audioFileId: started.audioFileId, key: row.storageKey, confirmed };
}
