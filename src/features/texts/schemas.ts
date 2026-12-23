import { z } from 'zod';
import { AUDIO_PEAK_MAX, AUDIO_PEAKS_COUNT } from '@/domain/audio';
import { findTimingProblem, hasTimings } from '@/domain/marking';
import { LANGUAGES } from '@/domain/settings';
import { normalizeTag, TAG_MAX_LENGTH, TAGS_MAX } from '@/domain/tags';
import { SEARCH_MAX } from '@/domain/text-search';
import {
  FULL_TRANSLATION_MAX,
  NOTES_MAX,
  normalizeMultiline,
  normalizeSourceUrl,
  normalizeTranslation,
  SENTENCE_NOTE_MAX,
  SENTENCES_MAX_PER_VARIANT,
  SOURCE_URL_MAX,
  sentencesTextLength,
  TEXT_MAX_PER_VARIANT,
  TITLE_MAX,
  TRANSLATION_MAX,
  VARIANT_LABEL_MAX,
  VARIANTS_MAX,
  VARIANTS_MIN,
  variantLabelProblems,
} from '@/domain/texts';

// O mesmo esquema valida o formulário e a server function. As mensagens aparecem na tela.
const language = z.enum(LANGUAGES, { message: 'Escolha um idioma da lista.' });

// Limite do valor cru, antes de qualquer normalização, com folga para os espaços que ela remove. O `pipe` não roda o
// que vem depois quando ele falha.
const raw = (max: number, message: string) => z.string().max(max * 2 + 1000, message);

const TRANSLATION_MESSAGE = 'A tradução da frase aceita até 2 mil caracteres.';
const NOTE_MESSAGE = 'A nota da frase aceita até 2 mil caracteres.';
const FULL_TRANSLATION_MESSAGE = 'A tradução completa aceita até 30 mil caracteres.';
const TEXT_MESSAGE = 'O texto passa de 20 mil caracteres por variante.';
const TITLE_MESSAGE = `O título aceita até ${TITLE_MAX} caracteres.`;
const LABEL_MESSAGE = `O nome da variante aceita até ${VARIANT_LABEL_MAX} caracteres.`;
const URL_MESSAGE = 'Informe um endereço http ou https válido.';

// Os campos novos não têm valor padrão: um app antigo, sem eles, recebe erro em vez de apagar o que foi traduzido.
const sentenceInput = z.strictObject({
  id: z.uuid().optional(),
  original: raw(TEXT_MAX_PER_VARIANT, TEXT_MESSAGE).pipe(z.string().trim().min(1, 'A frase não pode ficar vazia.')),
  endsParagraph: z.boolean(),
  translation: raw(TRANSLATION_MAX, TRANSLATION_MESSAGE).pipe(
    z.string().transform(normalizeTranslation).pipe(z.string().max(TRANSLATION_MAX, TRANSLATION_MESSAGE)),
  ),
  note: raw(SENTENCE_NOTE_MAX, NOTE_MESSAGE).pipe(
    z.string().transform(normalizeMultiline).pipe(z.string().max(SENTENCE_NOTE_MAX, NOTE_MESSAGE)),
  ),
  startMs: z.number().int().min(0).nullable(),
  endMs: z.number().int().min(0).nullable(),
});

const variantInput = z
  .strictObject({
    id: z.uuid().optional(),
    // Os campos novos da 1.5 não têm padrão: um app antigo, sem eles, recebe erro em vez de apagar marcações.
    audioFileId: z.uuid().nullable(),
    label: raw(VARIANT_LABEL_MAX, LABEL_MESSAGE).pipe(z.string().trim().max(VARIANT_LABEL_MAX, LABEL_MESSAGE)),
    fullTranslation: raw(FULL_TRANSLATION_MAX, FULL_TRANSLATION_MESSAGE).pipe(
      z.string().transform(normalizeMultiline).pipe(z.string().max(FULL_TRANSLATION_MAX, FULL_TRANSLATION_MESSAGE)),
    ),
    sentences: z
      .array(sentenceInput)
      .max(SENTENCES_MAX_PER_VARIANT, `Cada variante aceita até ${SENTENCES_MAX_PER_VARIANT} frases.`),
  })
  .superRefine((variant, ctx) => {
    if (sentencesTextLength(variant.sentences) > TEXT_MAX_PER_VARIANT) {
      ctx.addIssue({
        code: 'custom',
        path: ['sentences'],
        message: TEXT_MESSAGE,
      });
    }
    if (
      findTimingProblem(variant.sentences) !== null ||
      (hasTimings(variant.sentences) && variant.audioFileId === null)
    ) {
      ctx.addIssue({ code: 'custom', path: ['sentences'], message: 'As marcações da variante não são válidas.' });
    }
  });

// A tela normaliza a tag antes de enviar e nunca vê a mensagem do limite cru.
const tagInput = raw(TAG_MAX_LENGTH, 'Tag inválida.').pipe(
  z.string().transform(normalizeTag).pipe(z.string().min(1, 'A tag não pode ficar vazia.')),
);

const sourceUrl = raw(SOURCE_URL_MAX, URL_MESSAGE).pipe(
  z.string().transform((value, ctx) => {
    const url = normalizeSourceUrl(value);
    if (url === undefined) {
      ctx.addIssue({ code: 'custom', message: URL_MESSAGE });
      return z.NEVER;
    }
    return url;
  }),
);

export const saveTextInput = z
  .strictObject({
    id: z.uuid({ version: 'v7', message: 'Identificador do texto inválido.' }),
    // Versão em que a tela se baseou; 0 para texto novo.
    revision: z.number().int().min(0),
    title: raw(TITLE_MAX, TITLE_MESSAGE).pipe(
      z.string().trim().min(1, 'Dê um título ao texto.').max(TITLE_MAX, TITLE_MESSAGE),
    ),
    sourceUrl,
    language,
    translationLanguage: language,
    notes: z.string().max(NOTES_MAX, 'As notas aceitam até 20 mil caracteres.'),
    tags: z
      .array(tagInput)
      .max(TAGS_MAX, `Use até ${TAGS_MAX} tags.`)
      .refine((tags) => new Set(tags).size === tags.length, 'Há tags repetidas.'),
    variants: z
      .array(variantInput)
      .min(VARIANTS_MIN, 'O texto precisa de pelo menos uma variante.')
      .max(VARIANTS_MAX, `Use até ${VARIANTS_MAX} variantes.`),
    cardsAcknowledged: z
      .array(z.uuid())
      .max(VARIANTS_MAX * SENTENCES_MAX_PER_VARIANT)
      .default([]),
  })
  .superRefine((input, ctx) => {
    if (input.language === input.translationLanguage) {
      ctx.addIssue({
        code: 'custom',
        path: ['translationLanguage'],
        message: 'A tradução precisa ser em outro idioma que o do texto.',
      });
    }
    for (const { index, problem } of variantLabelProblems(input.variants.map((variant) => variant.label))) {
      ctx.addIssue({
        code: 'custom',
        path: ['variants', index, 'label'],
        message: problem === 'empty' ? 'Dê um nome à variante.' : 'Já existe uma variante com esse nome.',
      });
    }
  });
export type SaveTextInput = z.input<typeof saveTextInput>;

export const textIdInput = z.strictObject({ id: z.string().max(100) });

export const searchTextsInput = z.strictObject({ term: z.string().max(SEARCH_MAX) });

// `?passo=2` abre o passo das traduções e `?passo=3` o do áudio; qualquer outro valor é ignorado e abre o passo 1.
export const editorSearch = z.object({
  passo: z
    .union([z.literal(2), z.literal('2'), z.literal(3), z.literal('3')])
    .transform((value): 2 | 3 => (Number(value) === 3 ? 3 : 2))
    .optional()
    .catch(undefined),
  // `?passo=3&modo=marcar`: o modo de marcar, dentro do passo 3. Qualquer outro valor é ignorado.
  modo: z.literal('marcar').optional().catch(undefined),
  // `?variante=<id>`: a variante aberta (o id do servidor; omitido na primeira). Outro valor abre a primeira.
  variante: z.string().min(1).max(100).optional().catch(undefined),
});

// O servidor confere de novo os limites que o navegador já conferiu (arquivo, duração e onda).
export const startAudioUploadInput = z.strictObject({
  variantId: z.uuid(),
  fileName: z.string().min(1).max(1000),
  sizeBytes: z.number().int(),
});

export const confirmAudioUploadInput = z.strictObject({
  audioFileId: z.uuid(),
  variantId: z.uuid(),
  durationMs: z.number().int(),
  peaks: z.array(z.number().int().min(0).max(AUDIO_PEAK_MAX)).length(AUDIO_PEAKS_COUNT),
});

export const textAudiosInput = z.strictObject({ textId: z.uuid() });
