import { and, asc, count, desc, eq, inArray, max, notExists, notInArray, type SQL, sql } from 'drizzle-orm';
import { findTimingProblem, hasTimings } from '@/domain/marking';
import { isLanguage, type Language } from '@/domain/settings';
import { incompleteReason } from '@/domain/text-list';
import { parseSearchTerm, type SearchTerm } from '@/domain/text-search';
import {
  PHASES,
  type Phase,
  type TextDocument,
  type TextInput,
  type TextSummary,
  type VariantDocument,
  type VariantDraft,
} from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { type AudioRef, audioOfVariantsLeaving, removeAudioFiles } from '../audio/audio';
import type { Db } from '../db/client';
import {
  audioFile,
  card,
  cardReview,
  listen,
  phaseChange,
  sentence,
  studySession,
  tag,
  textTable,
  textTag,
  textVariant,
} from '../db/schema';
import { normalizeSql } from '../db/schema/search-normalize';
import { readSettings } from '../settings/settings';
import type { StorageAdapter } from '../storage/storage';
import { linkedWordIds, pruneWords, readSentenceSources, syncTextWords } from '../words/sync';
import { lockUser } from './lock';

// O teste usa a conexão da transação; o app, o pool. Os dois têm a mesma interface de consulta.
export type Executor = Pick<
  Db,
  'select' | 'selectDistinctOn' | 'insert' | 'update' | 'delete' | 'execute' | 'transaction'
>;

export type SaveTextResult =
  // `timingsDiscarded`: IDs das variantes cujos tempos vinham de outro áudio e não foram gravados.
  | { status: 'saved'; text: TextDocument; timingsDiscarded: string[] }
  // Tempos que o servidor não aceita (pela metade, fora de ordem, sobrepostos, além do áudio, sem áudio): nada gravado.
  | { status: 'invalid' }
  | { status: 'conflict'; currentRevision: number }
  // O salvamento apagaria cards que o usuário não aceitou perder: nada gravado. Todas as frases com card que saem.
  | { status: 'cards-at-risk'; sentenceIds: string[] }
  | { status: 'not-found' };

export type NewTextData = {
  language: Language;
  translationLanguage: Language;
  userTags: string[];
  // O desconto da marcação (Ajustes) viaja junto: o texto salvo pela primeira vez já abre a marcação com ele.
  markOffsetMs: number;
};
export type TextForEdit =
  | { status: 'found'; text: TextDocument; userTags: string[]; markOffsetMs: number }
  | { status: 'not-found' };

type TextRow = typeof textTable.$inferSelect;

const isPhase = (value: string): value is Phase => PHASES.some((phase) => phase === value);

async function loadDocument(db: Executor, row: TextRow): Promise<TextDocument> {
  if (!isLanguage(row.language) || !isLanguage(row.translationLanguage) || !isPhase(row.phase)) {
    throw new Error('Idioma ou fase desconhecidos em text');
  }
  const variants = await db
    .select()
    .from(textVariant)
    .where(eq(textVariant.textId, row.id))
    .orderBy(asc(textVariant.position));
  const sentences =
    variants.length === 0
      ? []
      : await db
          .select()
          .from(sentence)
          .where(
            inArray(
              sentence.variantId,
              variants.map((variant) => variant.id),
            ),
          )
          .orderBy(asc(sentence.position));
  const tags = await db
    .select({ name: tag.name })
    .from(textTag)
    .innerJoin(tag, eq(tag.id, textTag.tagId))
    .where(eq(textTag.textId, row.id))
    .orderBy(asc(textTag.position));
  return {
    id: row.id,
    number: row.number,
    revision: row.revision,
    title: row.title,
    sourceUrl: row.sourceUrl,
    language: row.language,
    translationLanguage: row.translationLanguage,
    phase: row.phase,
    notes: row.notes,
    tags: tags.map((item) => item.name),
    variants: variants.map(
      (variant): VariantDocument => ({
        id: variant.id,
        label: variant.label,
        fullTranslation: variant.fullTranslation,
        audioFileId: variant.audioFileId,
        sentences: sentences
          .filter((item) => item.variantId === variant.id)
          .map((item) => ({
            id: item.id,
            original: item.original,
            endsParagraph: item.endsParagraph,
            translation: item.translation,
            note: item.note,
            startMs: item.startMs,
            endMs: item.endMs,
          })),
      }),
    ),
  };
}

// Texto que não existe e texto de outro usuário são o mesmo resultado: `null`.
export async function readText(db: Executor, userId: string, id: string): Promise<TextDocument | null> {
  const [row] = await db
    .select()
    .from(textTable)
    .where(and(eq(textTable.id, id), eq(textTable.userId, userId)));
  return row ? loadDocument(db, row) : null;
}

export async function listUserTags(db: Executor, userId: string): Promise<string[]> {
  const rows = await db.select({ name: tag.name }).from(tag).where(eq(tag.userId, userId)).orderBy(asc(tag.name));
  return rows.map((row) => row.name);
}

// Idiomas padrão de Ajustes e as tags já usadas, para o formulário de texto novo.
export async function readNewTextData(db: Executor, userId: string): Promise<NewTextData> {
  const settings = await readSettings(db, userId);
  return {
    language: settings.defaultTextLanguage,
    translationLanguage: settings.defaultTranslationLanguage,
    userTags: await listUserTags(db, userId),
    markOffsetMs: settings.markOffsetMs,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ID que nem é UUID, texto que não existe e texto de outro usuário dão o mesmo resultado.
export async function readTextForEdit(db: Executor, userId: string, id: string): Promise<TextForEdit> {
  if (!UUID.test(id)) return { status: 'not-found' };
  const text = await readText(db, userId, id);
  if (!text) return { status: 'not-found' };
  const [userTags, settings] = await Promise.all([listUserTags(db, userId), readSettings(db, userId)]);
  return { status: 'found', text, userTags, markOffsetMs: settings.markOffsetMs };
}

function latestOf(a: Date | null, b: Date | null): Date | null {
  if (a === null || b === null) return a ?? b;
  return a.getTime() >= b.getTime() ? a : b;
}

// Todos os textos do usuário, arquivados inclusive (`archived`): a lista mostra os ativos e conta os arquivados, a
// tela de arquivados mostra o resto. Sem frases no payload, só contagens.
export async function listTexts(db: Executor, userId: string): Promise<TextSummary[]> {
  const rows = await db.select().from(textTable).where(eq(textTable.userId, userId)).orderBy(desc(textTable.number));
  if (rows.length === 0) return [];
  const textIds = rows.map((row) => row.id);
  const tagRows = await db
    .select({ textId: textTag.textId, name: tag.name })
    .from(textTag)
    .innerJoin(tag, eq(tag.id, textTag.tagId))
    .where(inArray(textTag.textId, textIds))
    .orderBy(asc(textTag.position));
  const variantRows = await db
    .select({ id: textVariant.id, textId: textVariant.textId, audioFileId: textVariant.audioFileId })
    .from(textVariant)
    .where(inArray(textVariant.textId, textIds))
    .orderBy(asc(textVariant.position));
  const countRows =
    variantRows.length === 0
      ? []
      : await db
          .select({ variantId: sentence.variantId, total: count(), marked: count(sentence.startMs) })
          .from(sentence)
          .where(
            inArray(
              sentence.variantId,
              variantRows.map((variant) => variant.id),
            ),
          )
          .groupBy(sentence.variantId);
  const listenRows = await db
    .select({ textId: listen.textId, total: count(), last: max(listen.listenedAt) })
    .from(listen)
    .where(and(eq(listen.userId, userId), inArray(listen.textId, textIds)))
    .groupBy(listen.textId);
  const listensByText = new Map(listenRows.map((row) => [row.textId, row]));
  const sessionRows = await db
    .select({ textId: studySession.textId, last: max(studySession.endedAt) })
    .from(studySession)
    .where(and(eq(studySession.userId, userId), inArray(studySession.textId, textIds)))
    .groupBy(studySession.textId);
  const lastSessionByText = new Map(sessionRows.map((row) => [row.textId, row.last]));
  const textsWithOtherEvents = await textIdsWithOtherEvents(db, userId, textIds);
  const countsByVariant = new Map(countRows.map((row) => [row.variantId, row]));
  const variantsByText = new Map<string, { sentenceCount: number; hasAudio: boolean; markedCount: number }[]>();
  for (const variant of variantRows) {
    const variants = variantsByText.get(variant.textId) ?? [];
    const counts = countsByVariant.get(variant.id);
    variants.push({
      sentenceCount: counts?.total ?? 0,
      hasAudio: variant.audioFileId !== null,
      markedCount: counts?.marked ?? 0,
    });
    variantsByText.set(variant.textId, variants);
  }
  return rows.map((row) => {
    if (!isPhase(row.phase)) throw new Error('Fase desconhecida em text');
    const variants = variantsByText.get(row.id) ?? [];
    const lastListen = listensByText.get(row.id)?.last ?? null;
    const lastSession = lastSessionByText.get(row.id) ?? null;
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      phase: row.phase,
      tags: tagRows.filter((item) => item.textId === row.id).map((item) => item.name),
      // Frases da primeira variante.
      sentenceCount: variants[0]?.sentenceCount ?? 0,
      incompleteReason: incompleteReason(variants),
      archived: row.archivedAt !== null,
      createdAt: row.createdAt.toISOString(),
      listens: listensByText.get(row.id)?.total ?? 0,
      lastListenAt: lastListen?.toISOString() ?? null,
      lastStudiedAt: latestOf(lastListen, lastSession)?.toISOString() ?? null,
      hasHistory: listensByText.has(row.id) || textsWithOtherEvents.has(row.id),
    };
  });
}

// Só os IDs dos textos ativos do usuário que casam com o termo; fase, tags e ordem ficam no navegador. O termo passa
// pela mesma normalização das colunas (`normalizeSql`). `%`, `_` e `\` valem como texto. Cada ramo do UNION usa o
// índice de trigramas de uma tabela; um OR entre tabelas os impediria. Termo de 1 ou 2 letras não usa o índice.
export function searchQuery(userId: string, term: SearchTerm): SQL | null {
  if (term.kind === 'empty') return null;
  const byNumber = (value: number | null) =>
    value === null
      ? null
      : sql`select t.id from ${textTable} t where t.user_id = ${userId} and t.archived_at is null and t.number = ${value}`;
  if (term.kind === 'number') {
    return byNumber(term.number);
  }
  const pattern = sql`'%' || ${normalizeSql(sql`${term.text.replace(/[\\%_]/g, '\\$&')}::text`)} || '%'`;
  const branches = [
    sql`select t.id from ${textTable} t where t.user_id = ${userId} and t.archived_at is null and t.title_search like ${pattern}`,
    sql`select t.id from ${sentence} s join ${textVariant} v on v.id = s.variant_id join ${textTable} t on t.id = v.text_id
      where s.original_search like ${pattern} and t.user_id = ${userId} and t.archived_at is null`,
    byNumber(term.number),
  ].filter((branch) => branch !== null);
  return sql.join(branches, sql` union `);
}

export async function searchTexts(db: Executor, userId: string, raw: string): Promise<string[]> {
  const query = searchQuery(userId, parseSearchTerm(raw));
  if (query === null) return [];
  const result = await db.execute<{ id: string }>(query);
  return result.rows.map((row) => row.id);
}

const variantContent = (variant: VariantDocument | VariantDraft) => [
  variant.label,
  variant.fullTranslation,
  variant.sentences.map((s) => [s.original, s.endsParagraph, s.translation, s.note, s.startMs, s.endMs]),
];

// Compara o conteúdo, sem IDs: o reenvio de uma resposta perdida traz frases sem ID.
function sameContent(current: TextDocument, input: TextInput): boolean {
  return (
    current.title === input.title &&
    current.sourceUrl === input.sourceUrl &&
    current.language === input.language &&
    current.translationLanguage === input.translationLanguage &&
    current.notes === input.notes &&
    JSON.stringify(current.tags) === JSON.stringify(input.tags) &&
    JSON.stringify(current.variants.map(variantContent)) === JSON.stringify(input.variants.map(variantContent))
  );
}

class InvalidTimingError extends Error {}

class CardsAtRiskError extends Error {
  readonly sentenceIds: string[];

  constructor(sentenceIds: string[]) {
    super('cards em risco');
    this.sentenceIds = sentenceIds;
  }
}

// Sob a trava do usuário, a mesma de quem adiciona card: nenhum card entra entre esta conferência e o apagar.
async function assertNoCardAtRisk(db: Executor, userId: string, leaving: string[], acknowledged: readonly string[]) {
  if (leaving.length === 0) return;
  const rows = await db
    .selectDistinctOn([card.sentenceId], { sentenceId: card.sentenceId })
    .from(card)
    .where(and(eq(card.userId, userId), inArray(card.sentenceId, leaving)));
  const accepted = new Set(acknowledged);
  if (rows.every((row) => accepted.has(row.sentenceId))) return;
  throw new CardsAtRiskError(rows.map((row) => row.sentenceId));
}

type WrittenVariants = { released: AudioRef[]; timingsDiscarded: string[] };

// Os tempos de uma variante são do áudio que ela tem agora. Roda sob a trava do usuário, a mesma de quem confirma um
// áudio: ou o áudio já mudou e os tempos vindos do antigo caem aqui, ou o Salvar entra primeiro e a confirmação apaga.
// Devolve os tempos a gravar e se foram descartados; tempo inválido lança e a transação desfaz tudo.
function resolveTimings(
  variant: VariantDraft,
  current: { audioFileId: string | null; durationMs: number | null } | undefined,
): { sentences: VariantDraft['sentences']; discarded: boolean } {
  if (!hasTimings(variant.sentences)) return { sentences: variant.sentences, discarded: false };
  // Variante nova ou sem áudio não tem a que prender tempo.
  if (current === undefined || current.audioFileId === null || variant.audioFileId === null) {
    throw new InvalidTimingError();
  }
  if (findTimingProblem(variant.sentences) !== null) throw new InvalidTimingError();
  if (variant.audioFileId !== current.audioFileId) {
    return { sentences: variant.sentences.map((item) => ({ ...item, startMs: null, endMs: null })), discarded: true };
  }
  if (findTimingProblem(variant.sentences, current.durationMs ?? undefined) !== null) throw new InvalidTimingError();
  return { sentences: variant.sentences, discarded: false };
}

async function writeVariantsAndSentences(
  db: Executor,
  userId: string,
  textId: string,
  input: TextInput,
): Promise<WrittenVariants> {
  const existingVariants = await db
    .select({ id: textVariant.id, audioFileId: textVariant.audioFileId, durationMs: audioFile.durationMs })
    .from(textVariant)
    .leftJoin(audioFile, eq(audioFile.id, textVariant.audioFileId))
    .where(eq(textVariant.textId, textId));
  const ownedVariants = new Set(existingVariants.map((row) => row.id));
  const currentAudio = new Map(existingVariants.map((row) => [row.id, row]));
  const timingsDiscarded: string[] = [];
  const sentenceOwner = new Map<string, string>();
  if (ownedVariants.size > 0) {
    const owned = await db
      .select({ id: sentence.id, variantId: sentence.variantId })
      .from(sentence)
      .where(inArray(sentence.variantId, [...ownedVariants]));
    for (const row of owned) sentenceOwner.set(row.id, row.variantId);
  }

  // ID que não é da variante (ou do texto) do usuário vale como novo, sem dizer se existe em outro lugar.
  const usedVariants = new Set<string>();
  const usedSentences = new Set<string>();
  const variantRows: (typeof textVariant.$inferInsert)[] = [];
  const sentenceRows: (typeof sentence.$inferInsert)[] = [];
  input.variants.forEach((variant, variantPosition) => {
    const keepVariant = variant.id !== undefined && ownedVariants.has(variant.id) && !usedVariants.has(variant.id);
    const variantId = keepVariant && variant.id !== undefined ? variant.id : newId();
    usedVariants.add(variantId);
    variantRows.push({
      id: variantId,
      textId,
      label: variant.label,
      position: variantPosition,
      fullTranslation: variant.fullTranslation,
    });
    const timings = resolveTimings(variant, keepVariant ? currentAudio.get(variantId) : undefined);
    if (timings.discarded) timingsDiscarded.push(variantId);
    timings.sentences.forEach((item, position) => {
      const keep = item.id !== undefined && sentenceOwner.get(item.id) === variantId && !usedSentences.has(item.id);
      const sentenceId = keep && item.id !== undefined ? item.id : newId();
      usedSentences.add(sentenceId);
      sentenceRows.push({
        id: sentenceId,
        variantId,
        position,
        original: item.original,
        endsParagraph: item.endsParagraph,
        translation: item.translation,
        note: item.note,
        startMs: item.startMs,
        endMs: item.endMs,
      });
    });
  });

  const leaving = [...sentenceOwner.keys()].filter((id) => !usedSentences.has(id));
  await assertNoCardAtRisk(db, userId, leaving, input.cardsAcknowledged ?? []);

  const keptVariantIds = variantRows.map((row) => row.id ?? '');
  await db
    .insert(textVariant)
    .values(variantRows)
    .onConflictDoUpdate({
      target: textVariant.id,
      set: {
        label: sql.raw('excluded.label'),
        position: sql.raw('excluded.position'),
        fullTranslation: sql.raw('excluded.full_translation'),
        updatedAt: new Date(),
      },
    });
  // Os arquivos das variantes que saem são apagados do storage depois do commit (quem chama).
  const released = await audioOfVariantsLeaving(db, textId, keptVariantIds);
  await db.delete(textVariant).where(and(eq(textVariant.textId, textId), notInArray(textVariant.id, keptVariantIds)));
  const keptSentenceIds = sentenceRows.map((row) => row.id ?? '');
  await db
    .delete(sentence)
    .where(
      keptSentenceIds.length === 0
        ? inArray(sentence.variantId, keptVariantIds)
        : and(inArray(sentence.variantId, keptVariantIds), notInArray(sentence.id, keptSentenceIds)),
    );
  if (sentenceRows.length > 0) {
    await db
      .insert(sentence)
      .values(sentenceRows)
      .onConflictDoUpdate({
        target: sentence.id,
        set: {
          position: sql.raw('excluded.position'),
          original: sql.raw('excluded.original'),
          endsParagraph: sql.raw('excluded.ends_paragraph'),
          translation: sql.raw('excluded.translation'),
          note: sql.raw('excluded.note'),
          startMs: sql.raw('excluded.start_ms'),
          endMs: sql.raw('excluded.end_ms'),
          updatedAt: new Date(),
        },
      });
  }
  return { released, timingsDiscarded };
}

// Tag sem texto some. Roda sob a trava do usuário, então nenhum outro salvamento está ligando a tag agora.
async function deleteUnusedTags(db: Executor, userId: string) {
  await db
    .delete(tag)
    .where(
      and(eq(tag.userId, userId), notExists(db.select({ one: sql`1` }).from(textTag).where(eq(textTag.tagId, tag.id)))),
    );
}

async function writeTags(db: Executor, userId: string, textId: string, names: readonly string[]) {
  await db.delete(textTag).where(eq(textTag.textId, textId));
  if (names.length > 0) {
    await db
      .insert(tag)
      .values(names.map((name) => ({ id: newId(), userId, name })))
      .onConflictDoNothing({ target: [tag.userId, tag.name] });
    const rows = await db
      .select({ id: tag.id, name: tag.name })
      .from(tag)
      .where(and(eq(tag.userId, userId), inArray(tag.name, [...names])));
    const idByName = new Map(rows.map((row) => [row.name, row.id]));
    await db.insert(textTag).values(
      names.map((name, position) => {
        const tagId = idByName.get(name);
        if (tagId === undefined) throw new Error('tag sumiu durante a transação');
        return { textId, tagId, position };
      }),
    );
  }
  await deleteUnusedTags(db, userId);
}

// Grava o documento inteiro numa transação. A trava do usuário (advisory) ordena criações, números e tags; a linha
// do texto é travada ao conferir a versão. Tudo ou nada: qualquer erro desfaz.
// `storage` apaga, depois do commit, o áudio das variantes que saíram; sem ele o registro fica e a limpeza do próximo
// envio cuida do arquivo.
export async function saveText(
  db: Executor,
  userId: string,
  input: TextInput,
  storage?: StorageAdapter,
): Promise<SaveTextResult> {
  let released: AudioRef[] = [];
  const result = await db
    .transaction(async (tx): Promise<SaveTextResult> => {
      await lockUser(tx, userId);
      const [existing] = await tx
        .select()
        .from(textTable)
        .where(and(eq(textTable.id, input.id), eq(textTable.userId, userId)))
        .for('update');

      const fields = {
        title: input.title,
        sourceUrl: input.sourceUrl,
        language: input.language,
        translationLanguage: input.translationLanguage,
        notes: input.notes,
        // As palavras são acertadas nesta mesma transação.
        wordsSyncedAt: new Date(),
      };
      let row: TextRow;
      if (!existing) {
        if (input.revision !== 0) return { status: 'not-found' };
        const [next] = await tx
          .select({ value: sql<number>`coalesce(max(${textTable.number}), 0) + 1` })
          .from(textTable)
          .where(eq(textTable.userId, userId));
        const [created] = await tx
          .insert(textTable)
          .values({ id: input.id, userId, number: next?.value ?? 1, ...fields })
          .onConflictDoNothing({ target: textTable.id })
          .returning();
        // O ID já existe e é de outro usuário: responde como inexistente.
        if (!created) return { status: 'not-found' };
        row = created;
      } else if (existing.revision !== input.revision) {
        const current = await loadDocument(tx, existing);
        return sameContent(current, input)
          ? { status: 'saved', text: current, timingsDiscarded: [] }
          : { status: 'conflict', currentRevision: existing.revision };
      } else {
        const [updated] = await tx
          .update(textTable)
          .set({ ...fields, revision: existing.revision + 1 })
          .where(eq(textTable.id, existing.id))
          .returning();
        if (!updated) throw new Error('text sumiu durante a transação');
        row = updated;
      }

      // Antes de gravar: as frases que saem levam as ocorrências junto.
      const linkedBefore = await linkedWordIds(tx, userId, row.id);
      const sourcesBefore = JSON.stringify(await readSentenceSources(tx, userId, row.id));
      const written = await writeVariantsAndSentences(tx, userId, row.id, input);
      released = written.released;
      // Editar tradução, marcação ou nota não relê as palavras.
      const sources = await readSentenceSources(tx, userId, row.id);
      const sameWords =
        existing !== undefined &&
        existing.wordsSyncedAt !== null &&
        existing.language === input.language &&
        JSON.stringify(sources) === sourcesBefore;
      if (!sameWords) await syncTextWords(tx, userId, row.id, input.language, sources, linkedBefore);
      await writeTags(tx, userId, row.id, input.tags);
      return { status: 'saved', text: await loadDocument(tx, row), timingsDiscarded: written.timingsDiscarded };
    })
    .catch((error: unknown): SaveTextResult => {
      if (error instanceof InvalidTimingError) return { status: 'invalid' };
      if (error instanceof CardsAtRiskError) return { status: 'cards-at-risk', sentenceIds: error.sentenceIds };
      throw error;
    });
  if (storage) await removeAudioFiles(db, storage, released);
  return result;
}

export type ArchiveResult = { status: 'ok' } | { status: 'not-found' };

// Arquivar e desarquivar não mexem na revisão nem em `updated_at` (não é edição do conteúdo) e repetir não muda
// nada. Texto que não existe, que já foi apagado ou que é de outro usuário: `not-found`, o mesmo para os três.
async function setArchived(db: Executor, userId: string, id: string, archived: boolean): Promise<ArchiveResult> {
  if (!UUID.test(id)) return { status: 'not-found' };
  const rows = await db
    .update(textTable)
    .set({
      archivedAt: archived ? sql`coalesce(${textTable.archivedAt}, now())` : null,
      updatedAt: sql`${textTable.updatedAt}`,
    })
    .where(and(eq(textTable.id, id), eq(textTable.userId, userId)))
    .returning({ id: textTable.id });
  return rows.length === 0 ? { status: 'not-found' } : { status: 'ok' };
}

export const archiveText = (db: Executor, userId: string, id: string) => setArchived(db, userId, id, true);
export const unarchiveText = (db: Executor, userId: string, id: string) => setArchived(db, userId, id, false);

export type DeleteTextResult = { status: 'ok' } | { status: 'has_history' };

// Texto com escuta, mudança de fase, sessão de estudo ou resposta de card não se apaga (D14, D19, D12 da 1.9; 2.1b).
async function textHasEvents(db: Executor, textId: string): Promise<boolean> {
  const [heard] = await db.select({ id: listen.id }).from(listen).where(eq(listen.textId, textId)).limit(1);
  if (heard) return true;
  const [moved] = await db
    .select({ id: phaseChange.id })
    .from(phaseChange)
    .where(eq(phaseChange.textId, textId))
    .limit(1);
  if (moved) return true;
  const [studied] = await db
    .select({ id: studySession.id })
    .from(studySession)
    .where(eq(studySession.textId, textId))
    .limit(1);
  if (studied) return true;
  const [answered] = await db
    .select({ id: cardReview.id })
    .from(cardReview)
    .where(eq(cardReview.textId, textId))
    .limit(1);
  return answered !== undefined;
}

// Dos textos dados, os que têm mudança de fase, sessão de estudo ou resposta de card (a escuta a lista traz à parte, com a contagem).
async function textIdsWithOtherEvents(db: Executor, userId: string, textIds: string[]): Promise<Set<string>> {
  const [moved, studied, answered] = await Promise.all([
    db
      .select({ textId: phaseChange.textId })
      .from(phaseChange)
      .where(and(eq(phaseChange.userId, userId), inArray(phaseChange.textId, textIds)))
      .groupBy(phaseChange.textId),
    db
      .select({ textId: studySession.textId })
      .from(studySession)
      .where(and(eq(studySession.userId, userId), inArray(studySession.textId, textIds)))
      .groupBy(studySession.textId),
    db
      .select({ textId: cardReview.textId })
      .from(cardReview)
      .where(and(eq(cardReview.userId, userId), inArray(cardReview.textId, textIds)))
      .groupBy(cardReview.textId),
  ]);
  // Sessão sem texto é a da revisão de cards: não prende texto nenhum.
  return new Set([...moved, ...studied, ...answered].flatMap((row) => (row.textId === null ? [] : [row.textId])));
}

// Violação de chave estrangeira (23503): a escuta, a mudança de fase ou a sessão entrou entre a conferência e o apagar. O driver às vezes embrulha o erro.
function isForeignKeyViolation(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  const cause = (error as { cause?: unknown } | null)?.cause;
  return code === '23503' || (cause !== undefined && isForeignKeyViolation(cause));
}

// Remove o texto (variantes, frases e vínculos de tag saem em cascata) e as tags que ficaram sem texto. Mesma trava
// do salvamento: um salvamento simultâneo termina antes ou depois, nunca no meio. Apagar o que já não existe é
// sucesso, igual a apagar texto de outro usuário (nada revela se existe). Texto com escuta, mudança de fase sessão de estudo ou resposta de card não se apaga (D14, D19): a
// conferência é feita na mesma transação do apagar, e o banco recusa também (as chaves de `listen.text_id`, `phase_change.text_id` `study_session.text_id` e `card_review.text_id` não cascateiam),
// o que cobre o evento que chega entre as duas instruções. Nada é apagado nesse caso.
export async function deleteText(
  db: Executor,
  userId: string,
  id: string,
  storage?: StorageAdapter,
): Promise<DeleteTextResult> {
  if (!UUID.test(id)) return { status: 'ok' };
  let released: AudioRef[] = [];
  try {
    const refused = await db.transaction(async (tx) => {
      await lockUser(tx, userId);
      // As chaves são lidas aqui, sob a trava; os arquivos saem do storage só depois do commit.
      const [owned] = await tx
        .select({ id: textTable.id })
        .from(textTable)
        .where(and(eq(textTable.id, id), eq(textTable.userId, userId)));
      if (owned) {
        if (await textHasEvents(tx, owned.id)) return true;
      }
      released = owned ? await audioOfVariantsLeaving(tx, owned.id) : [];
      const linked = owned ? await linkedWordIds(tx, userId, owned.id) : [];
      await tx.delete(textTable).where(and(eq(textTable.id, id), eq(textTable.userId, userId)));
      await deleteUnusedTags(tx, userId);
      await pruneWords(tx, userId, linked);
      return false;
    });
    if (refused) return { status: 'has_history' };
  } catch (error) {
    if (isForeignKeyViolation(error)) return { status: 'has_history' };
    throw error;
  }
  if (storage) await removeAudioFiles(db, storage, released);
  return { status: 'ok' };
}
