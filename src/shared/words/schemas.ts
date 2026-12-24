import { z } from 'zod';
import { LANGUAGES } from '@/domain/settings';
import { TEXT_MAX_PER_VARIANT } from '@/domain/texts';
import { TERM_MAX, TERM_TOO_LONG } from '@/domain/words/extract';
import { MEANING_MAX, NOTE_MAX, type WordOp } from '@/domain/words/ops';

// Entradas das server functions de palavras e o item da fila do aparelho.

const status = z.enum(['new', 'learning', 'known', 'ignored']);
const language = z.enum(LANGUAGES);

const common = {
  // v7 como nas outras filas: o servidor deduplica por ele.
  id: z.uuid({ version: 'v7' }),
  at: z.iso.datetime({ offset: true }),
  source: z.enum(['triage', 'reading', 'words']),
  language,
};

function operations(term: z.ZodString) {
  const terms = z.array(term).min(1).max(20_000);
  return {
    status: { ...common, kind: z.literal('status'), terms, status },
    meaning: { ...common, kind: z.literal('meaning'), term, value: z.string().max(MEANING_MAX) },
    note: { ...common, kind: z.literal('note'), term, value: z.string().max(NOTE_MAX) },
    group: { ...common, kind: z.literal('group'), term, baseTerm: term },
    ungroup: { ...common, kind: z.literal('ungroup'), term },
  };
}

// A fila lê o que está guardado sem o limite do termo: recusada aqui, a escolha sumiria calada. Ela vai ao servidor,
// que a recusa de vez, e a tela avisa.
const stored = operations(z.string().min(1).max(TEXT_MAX_PER_VARIANT));
const accepted = operations(z.string().min(1).max(TERM_MAX, TERM_TOO_LONG));

// O item da fila: a operação mais o que só o aparelho usa (`baseStatus`).
export const queuedWordOpSchema = z.union([
  z.strictObject(stored.status),
  z.strictObject(stored.meaning),
  z.strictObject(stored.note),
  z.strictObject({ ...stored.group, baseStatus: status.optional() }),
  z.strictObject(stored.ungroup),
]) satisfies z.ZodType<WordOp>;

// `userId` é a conta que o aparelho acha que está no app: se a sessão for de outra, o servidor não grava.
const owned = { userId: z.uuid() };

export const applyWordOpInput = z.union([
  z.strictObject({ ...accepted.status, ...owned }),
  z.strictObject({ ...accepted.meaning, ...owned }),
  z.strictObject({ ...accepted.note, ...owned }),
  z.strictObject({ ...accepted.group, ...owned }),
  z.strictObject({ ...accepted.ungroup, ...owned }),
]);

export type ApplyWordOpInput = z.infer<typeof applyWordOpInput>;

// O que a server function recebe: o recusado vira `null` e é respondido como recusa definitiva. Lançar faria a fila do
// aparelho tentar para sempre, e prenderia as escolhas seguintes.
export const receivedWordOp = applyWordOpInput.nullable().catch(null);

// Id que não é texto ou passa do limite vira '' e dá "não encontrado", como o de um texto que não existe.
export const textWordsInput = z.strictObject({ textId: z.string().max(100).catch('') });
export const dictionaryInput = z.strictObject({ language: language.optional() });

// Termo acima do limite não é palavra: vira '' e dá "não encontrado".
const wordKey = { language, term: z.string().max(TERM_MAX).catch('') };
export const wordDetailInput = z.strictObject(wordKey);
export const wordSentencesInput = z.strictObject({ ...wordKey, page: z.number().int().min(1).max(10_000) });
