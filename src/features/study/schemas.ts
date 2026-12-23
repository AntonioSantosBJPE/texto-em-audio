import { z } from 'zod';
import { isValidPhaseChange } from '@/domain/phase';
import { isConsistentSession } from '@/domain/study-clock';
import { PHASES } from '@/domain/texts';

// Id que não é texto ou passa do limite vira '' e dá "não encontrado" como qualquer outro id sem texto, em vez de um
// erro de validação.
export const studyTextInput = z.strictObject({ id: z.string().max(100).catch('') });

export const cardSentenceInput = z.strictObject({ sentenceId: z.uuid() });
export const removeCardsInput = z.strictObject({ sentenceId: z.uuid(), confirmed: z.boolean().default(false) });
export const cardVariantInput = z.strictObject({ variantId: z.uuid() });

// `?variante=<id>`: qualquer outro valor (vazio, comprido demais, de outro tipo) é ignorado e abre a primeira variante.
const variantSearch = z.string().min(1).max(100).optional().catch(undefined);

export const detailSearch = z.object({ variante: variantSearch });

// O Praticar guarda só a variante: a posição do áudio não vai para a URL.
export const practiceSearch = detailSearch;

// `?frase=<número>`: inteiro de 1 em diante, como número ou texto de dígitos. O resto é ignorado (abre a primeira).
const sentenceSearch = z
  .union([z.number(), z.string().regex(/^\d{1,9}$/)])
  .transform((value) => (typeof value === 'number' ? value : Number(value)))
  .pipe(z.number().int().min(1))
  .optional()
  .catch(undefined);

// `?repetir=<N>` ou `?minutos=<X>` do Dominar: número ou texto de dígitos. Se o valor vale (limites e passo) quem decide é o
// domínio (`repeatModeFromSearch`); aqui lixo de outro tipo vira "sem valor".
const repeatValue = z
  .union([z.number(), z.string().regex(/^\d{1,6}$/)])
  .transform((value) => (typeof value === 'number' ? value : Number(value)))
  .optional()
  .catch(undefined);

export const dominateSearch = z.object({ variante: variantSearch, repetir: repeatValue, minutos: repeatValue });

export const unravelSearch = z.object({ variante: variantSearch, frase: sentenceSearch });

// A escuta que o aparelho guarda e envia (spec 1.7, D6). O ID é do aparelho (UUID v7); o horário é o do aparelho, e o
// servidor confere que não passa de 5 min no futuro. `phase` vem do texto e `userId` da sessão, nunca do cliente. `source`
// vem do aparelho (Praticar e Dominar gravam `study`, a playlist grava `playlist`): é só um rótulo, limitado ao enum, e sem
// efeito de segurança (spec 1.10, decisão 4).
export const recordListenInput = z.strictObject({
  id: z.uuid({ version: 'v7' }),
  // A conta que o aparelho acha que está no app: se a sessão for de outra (troca em outra aba), o servidor não grava.
  userId: z.uuid(),
  textId: z.uuid(),
  variantId: z.uuid(),
  source: z.enum(['study', 'playlist']).default('study'),
  listenedAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
});

// Batida da sessão de estudo (spec 1.9, D8): o aparelho manda o total, não o incremento, e o servidor guarda o maior. O ID e
// os horários são do aparelho; `userId`, como na escuta, é a conta que ele acha que está no app. A batida que não fecha as
// contas (fim antes do início, mais segundos que o intervalo) é erro de entrada: a tela nunca a envia.
const studySessionFields = {
  id: z.uuid({ version: 'v7' }),
  userId: z.uuid(),
  startedAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  endedAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  activeSeconds: z.number().int().min(0).max(604_800),
};

export const recordStudySessionInput = z
  .discriminatedUnion('mode', [
    z.strictObject({
      ...studySessionFields,
      mode: z.enum(['unravel', 'practice', 'master', 'playlist']),
      textId: z.uuid(),
      variantId: z.uuid(),
    }),
    // A revisão de cards não tem texto nem variante (spec 2.1b, D10).
    z.strictObject({ ...studySessionFields, mode: z.literal('cards'), textId: z.null(), variantId: z.null() }),
  ])
  .refine(
    (input) =>
      isConsistentSession({
        startedAtMs: input.startedAt.getTime(),
        endedAtMs: input.endedAt.getTime(),
        activeSeconds: input.activeSeconds,
      }),
    { message: 'Sessão inconsistente' },
  );

// Mudança de fase (spec 1.8, D10 a D12). O ID e o horário são do aparelho; a combinação impossível (mesma fase, voltar a
// `new`, avaliação faltando ou sobrando) é barrada aqui e a tela nunca a envia.
export const changePhaseInput = z
  .strictObject({
    id: z.uuid({ version: 'v7' }),
    textId: z.uuid(),
    fromPhase: z.enum(PHASES),
    toPhase: z.enum(PHASES),
    selfAssessment: z.union([z.literal(60), z.literal(80), z.literal(95)]).nullable(),
    changedAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  })
  .refine((input) => isValidPhaseChange(input.fromPhase, input.toPhase, input.selfAssessment), {
    message: 'Mudança de fase inválida',
  });
