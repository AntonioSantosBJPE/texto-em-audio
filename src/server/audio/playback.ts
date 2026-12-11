import { and, eq, inArray } from 'drizzle-orm';
import { PLAYABLE_MAX_VARIANTS, type PlayableAudio } from '@/domain/audio';
import { audioFile, textTable, textVariant } from '../db/schema';
import type { StorageAdapter } from '../storage/storage';
import type { Executor } from '../texts/texts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Os áudios prontos, só das variantes do usuário, na ordem pedida e sem repetir. Alheia, inexistente, sem áudio e ainda
// pendente não voltam, e nada diz por quê (quem pede não descobre o que existe). Texto arquivado ainda toca.
export async function readPlayableAudios(
  db: Executor,
  storage: StorageAdapter,
  userId: string,
  variantIds: readonly string[],
): Promise<PlayableAudio[]> {
  if (variantIds.length > PLAYABLE_MAX_VARIANTS) throw new RangeError(`no máximo ${PLAYABLE_MAX_VARIANTS} variantes`);
  const wanted = [...new Set(variantIds.filter((id) => UUID.test(id)))];
  if (wanted.length === 0) return [];
  const rows = await db
    .select({
      variantId: textVariant.id,
      textId: textTable.id,
      title: textTable.title,
      variantLabel: textVariant.label,
      audioFileId: audioFile.id,
      durationMs: audioFile.durationMs,
      storageKey: audioFile.storageKey,
      mimeType: audioFile.mimeType,
    })
    .from(textVariant)
    .innerJoin(textTable, eq(textTable.id, textVariant.textId))
    .innerJoin(audioFile, eq(audioFile.id, textVariant.audioFileId))
    .where(
      and(
        inArray(textVariant.id, wanted),
        eq(textTable.userId, userId),
        eq(audioFile.userId, userId),
        eq(audioFile.status, 'ready'),
      ),
    );
  const byVariant = new Map(rows.map((row) => [row.variantId, row]));
  const found = wanted.flatMap((id) => {
    const row = byVariant.get(id);
    return row && row.durationMs !== null ? [{ ...row, durationMs: row.durationMs }] : [];
  });
  return Promise.all(
    found.map(async ({ storageKey, mimeType, ...row }) => {
      const signed = await storage.signRead({ key: storageKey, contentType: mimeType });
      return { ...row, url: signed.url, expiresAt: signed.expiresAt.toISOString() };
    }),
  );
}
