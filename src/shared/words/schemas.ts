import { z } from 'zod';
import { LANGUAGES } from '@/domain/settings';
import { TEXT_MAX_PER_VARIANT } from '@/domain/texts';
import { MEANING_MAX, NOTE_MAX, type WordOp } from '@/domain/words/ops';

// Entradas das server functions de palavras e o item da fila do aparelho.

// Nenhum termo extraído de um texto é maior que o próprio texto; um teto menor recusaria para sempre o que existe.
const term = z.string().min(1).max(TEXT_MAX_PER_VARIANT);
const terms = z.array(term).min(1).max(20_000);
const status = z.enum(['new', 'learning', 'known', 'ignored']);
const language = z.enum(LANGUAGES);

const common = {
  // v7 como nas outras filas: o servidor deduplica por ele.
  id: z.uuid({ version: 'v7' }),
  at: z.iso.datetime({ offset: true }),
  source: z.enum(['triage', 'reading', 'words']),
  language,
};

const statusOp = { ...common, kind: z.literal('status'), terms, status };
const meaningOp = { ...common, kind: z.literal('meaning'), term, value: z.string().max(MEANING_MAX) };
const noteOp = { ...common, kind: z.literal('note'), term, value: z.string().max(NOTE_MAX) };
const groupOp = { ...common, kind: z.literal('group'), term, baseTerm: term };
const ungroupOp = { ...common, kind: z.literal('ungroup'), term };

// O item da fila: a operação mais o que só o aparelho usa (`baseStatus`).
export const queuedWordOpSchema = z.union([
  z.strictObject(statusOp),
  z.strictObject(meaningOp),
  z.strictObject(noteOp),
  z.strictObject({ ...groupOp, baseStatus: status.optional() }),
  z.strictObject(ungroupOp),
]) satisfies z.ZodType<WordOp>;

// `userId` é a conta que o aparelho acha que está no app: se a sessão for de outra, o servidor não grava.
const owned = { userId: z.uuid() };

export const applyWordOpInput = z.union([
  z.strictObject({ ...statusOp, ...owned }),
  z.strictObject({ ...meaningOp, ...owned }),
  z.strictObject({ ...noteOp, ...owned }),
  z.strictObject({ ...groupOp, ...owned }),
  z.strictObject({ ...ungroupOp, ...owned }),
]);

export type ApplyWordOpInput = z.infer<typeof applyWordOpInput>;

// Id que não é texto ou passa do limite vira '' e dá "não encontrado", como o de um texto que não existe.
export const textWordsInput = z.strictObject({ textId: z.string().max(100).catch('') });
export const dictionaryInput = z.strictObject({ language: language.optional() });

const wordKey = { language, term };
export const wordDetailInput = z.strictObject(wordKey);
export const wordSentencesInput = z.strictObject({ ...wordKey, page: z.number().int().min(1).max(10_000) });
