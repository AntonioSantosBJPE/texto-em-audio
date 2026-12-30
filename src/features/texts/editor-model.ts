import { isMarked, type Timed } from '@/domain/marking';
import {
  divideText,
  editSentence,
  joinSentences,
  mergeWithPrevious,
  removeSentence,
  type SentenceDraft,
  splitSentence,
} from '@/domain/sentences';
import type { Language } from '@/domain/settings';
import {
  FULL_TRANSLATION_MAX,
  normalizeMultiline,
  normalizeTranslation,
  SENTENCE_NOTE_MAX,
  type TextDocument,
  TRANSLATION_MAX,
} from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { type SaveTextInput, saveTextInput } from './schemas';

// Frase na tela: `key` é a identidade local (estável entre ações); `id` é a do servidor, quando já foi salva.
export type SentenceItem = {
  key: string;
  id?: string | undefined;
  original: string;
  endsParagraph: boolean;
  translation: string;
  note: string;
  // Tempos no áudio (spec 1.5), os dois ou nenhum.
  startMs: number | null;
  endMs: number | null;
  // Preenchida por "Distribuir" e ainda não conferida: some ao editar a frase ou ao salvar.
  suggested?: boolean | undefined;
  // Tempos postos pela sugestão (spec 4.3); `check`: o fim pede conferência. Só na tela: não vai ao servidor.
  timing?: 'suggested' | 'check' | 'confirmed' | undefined;
};

export type VariantState = {
  key: string;
  id?: string | undefined;
  label: string;
  fullTranslation: string;
  // O áudio a que os tempos das frases pertencem (o que a variante tinha quando a tela abriu ou salvou pela última vez).
  audioFileId: string | null;
  // O servidor descartou os tempos no último Salvar porque eram de outro áudio; a tela avisa e limpa a marca.
  timingsDiscarded?: boolean | undefined;
  // `text`: colando ou editando o texto completo; `list`: ajustando as frases.
  mode: 'text' | 'list';
  text: string;
  sentences: SentenceItem[];
};

export type EditorValues = {
  title: string;
  sourceUrl: string;
  language: Language;
  translationLanguage: Language;
  notes: string;
  tags: string[];
  // O que foi digitado no campo de tag e ainda não foi adicionado.
  tagDraft: string;
  variants: VariantState[];
  // "Editar frase" aberto: o que foi digitado e ainda não foi aplicado.
  sentenceDraft: { variantKey: string; sentenceKey: string; text: string } | null;
};

export type EditorSource =
  | { kind: 'new'; id: string; language: Language; translationLanguage: Language }
  | { kind: 'edit'; text: TextDocument };

export const emptyVariant = (label = ''): VariantState => ({
  key: newId(),
  label,
  fullTranslation: '',
  audioFileId: null,
  mode: 'text',
  text: '',
  sentences: [],
});

// As chaves do que vem carregado saem dos dados, não de `newId()`: o servidor e o navegador montam cada um a sua lista, e
// os `id` do DOM (os do servidor) precisam bater com as chaves do navegador. O que nasce depois usa `newId()`.
const FIRST_KEY = 'primeira';

export function valuesFromSource(source: EditorSource): EditorValues {
  if (source.kind === 'new') {
    return {
      title: '',
      sourceUrl: '',
      language: source.language,
      translationLanguage: source.translationLanguage,
      notes: '',
      tags: [],
      tagDraft: '',
      variants: [{ ...emptyVariant(), key: FIRST_KEY }],
      sentenceDraft: null,
    };
  }
  const { text } = source;
  // A revisão entra na chave: carregar a versão de outra aba continua remontando as linhas.
  const loadedKey = (id: string) => `${id}-r${text.revision}`;
  return {
    sentenceDraft: null,
    title: text.title,
    sourceUrl: text.sourceUrl ?? '',
    language: text.language,
    translationLanguage: text.translationLanguage,
    notes: text.notes,
    tags: [...text.tags],
    tagDraft: '',
    variants: text.variants.map((variant) => ({
      key: loadedKey(variant.id),
      id: variant.id,
      label: variant.label,
      fullTranslation: variant.fullTranslation,
      audioFileId: variant.audioFileId,
      mode: variant.sentences.length > 0 ? 'list' : 'text',
      text: '',
      sentences: variant.sentences.map((item) => ({ key: loadedKey(item.id), ...item })),
    })),
  };
}

export const sourceId = (source: EditorSource) => (source.kind === 'new' ? source.id : source.text.id);

const withoutTiming = (item: SentenceItem): SentenceItem => ({
  ...item,
  startMs: null,
  endMs: null,
  timing: undefined,
});

const withKeys = (drafts: readonly SentenceDraft[]): SentenceItem[] => drafts.map((d) => ({ key: newId(), ...d }));

// Texto colado ou alterado que ainda não virou frases.
export function needsDivision(variant: VariantState): boolean {
  return variant.mode === 'text' && variant.text.trim() !== joinSentences(variant.sentences);
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length;
}

// ---- Operações nas frases (devolvem a lista nova e a chave da frase que fica com o foco) ----

export type SentenceChange = { sentences: SentenceItem[]; focusKey: string | undefined };

export function divideVariant(variant: VariantState): VariantState {
  return { ...variant, mode: 'list', text: '', sentences: withKeys(divideText(variant.text)) };
}

export function mergeAt(items: SentenceItem[], index: number): SentenceChange {
  const previous = items[index - 1];
  if (previous === undefined) return { sentences: items, focusKey: items[index]?.key };
  const merged = mergeWithPrevious(items, index);
  const joined = merged[index - 1];
  const current = items[index];
  if (joined === undefined || current === undefined) return { sentences: merged, focusKey: previous.key };
  // A marca "sugerida" é só das traduções que ninguém digitou: se uma das partes tinha tradução digitada, a frase
  // unida não é mais só sugestão, e "Desfazer" não pode apagá-la.
  const typed = (item: SentenceItem) => isTranslated(item) && item.suggested !== true;
  const suggested = !(typed(previous) || typed(current)) && (previous.suggested === true || current.suggested === true);
  merged[index - 1] = { ...joined, suggested, timing: undefined };
  return { sentences: merged, focusKey: previous.key };
}

// Corta depois da palavra `afterWord` (0 é a primeira). A primeira parte conserva chave e ID.
export function cutAt(items: SentenceItem[], index: number, afterWord: number): SentenceChange {
  const item = items[index];
  if (item === undefined) return { sentences: items, focusKey: undefined };
  const words = item.original.split(' ');
  const offset = words.slice(0, afterWord + 1).join(' ').length;
  const result = splitSentence(items, index, offset);
  const head = result[index];
  const tail = result[index + 1];
  if (result.length === items.length || head === undefined || tail === undefined) {
    return { sentences: items, focusKey: item.key };
  }
  const next: SentenceItem[] = [
    ...items.slice(0, index),
    { ...withoutTiming(item), original: head.original, endsParagraph: head.endsParagraph },
    {
      key: newId(),
      original: tail.original,
      endsParagraph: tail.endsParagraph,
      translation: '',
      note: '',
      startMs: null,
      endMs: null,
    },
    ...items.slice(index + 1),
  ];
  return { sentences: next, focusKey: item.key };
}

export function editAt(items: SentenceItem[], index: number, text: string): SentenceChange {
  return { sentences: editSentence(items, index, text), focusKey: items[index]?.key };
}

// Depois de apagar, o foco vai para a frase que ocupa o lugar (ou a anterior, se era a última).
export function removeAt(items: SentenceItem[], index: number): SentenceChange {
  const sentences = removeSentence(items, index);
  return { sentences, focusKey: (sentences[index] ?? sentences[index - 1])?.key };
}

// ---- Variantes ----

export type NewVariantInput = {
  // Nome da variante que já existe: só pedido quando ela é a única e ainda não tem nome.
  currentLabel?: string | undefined;
  label: string;
  copy: boolean;
};

// A mensagem quando o nome não serve: vazio, ou igual (sem contar maiúsculas) ao de outra variante.
export function labelProblem(label: string, others: readonly string[]): string | undefined {
  const clean = label.trim();
  if (clean === '') return 'Dê um nome à variante.';
  if (others.some((other) => other.trim().toLowerCase() === clean.toLowerCase())) {
    return 'Já existe uma variante com esse nome.';
  }
  return undefined;
}

// A cópia leva só o conteúdo: variante e frases novas, sem ID, com chaves novas. Os tempos não vão, como o áudio.
function cloneVariant(source: VariantState, label: string): VariantState {
  return {
    key: newId(),
    label,
    fullTranslation: source.fullTranslation,
    audioFileId: null,
    mode: source.mode,
    text: source.text,
    sentences: source.sentences.map((item) => ({
      key: newId(),
      original: item.original,
      endsParagraph: item.endsParagraph,
      translation: item.translation,
      note: item.note,
      startMs: null,
      endMs: null,
    })),
  };
}

export function addVariant(
  variants: VariantState[],
  fromKey: string,
  input: NewVariantInput,
): { variants: VariantState[]; newKey: string } {
  const source = variants.find((variant) => variant.key === fromKey) ?? variants[0];
  const renamed =
    input.currentLabel === undefined
      ? variants
      : variants.map((variant) =>
          variant.key === source?.key ? { ...variant, label: input.currentLabel ?? '' } : variant,
        );
  const created = input.copy && source !== undefined ? cloneVariant(source, input.label) : emptyVariant(input.label);
  return { variants: [...renamed, created], newKey: created.key };
}

// Sai a variante; a tela passa para a vizinha (a anterior, ou a primeira se era a primeira).
export function removeVariant(
  variants: VariantState[],
  key: string,
): { variants: VariantState[]; focusKey: string | undefined } {
  const index = variants.findIndex((variant) => variant.key === key);
  if (index === -1 || variants.length < 2) return { variants, focusKey: variants[0]?.key };
  const next = variants.filter((variant) => variant.key !== key);
  return { variants: next, focusKey: (next[index - 1] ?? next[0])?.key };
}

// ---- Validação e envio ----

export type SentenceErrors = { translation?: string; note?: string };
export type VariantErrors = {
  label?: string;
  text?: string;
  sentences?: string;
  fullTranslation?: string;
  // Erros do passo 2, pela chave da frase.
  fields?: Record<string, SentenceErrors>;
};
export type EditorErrors = {
  title?: string;
  sourceUrl?: string;
  translationLanguage?: string;
  notes?: string;
  tags?: string;
  form?: string;
  variants: Record<string, VariantErrors>;
};
export type FocusTarget =
  | { field: 'title' | 'sourceUrl' | 'notes' | 'tagDraft' }
  | { field: 'variantText' | 'variantLabel' | 'variantSentences' | 'fullTranslation'; variantKey: string }
  | { field: 'translation' | 'note'; variantKey: string; sentenceKey: string };

export type Step = 1 | 2 | 3;

// O passo em que o campo mora: o Salvar leva a pessoa até ele.
export const stepOf = (target: FocusTarget): Step =>
  target.field === 'fullTranslation' || target.field === 'translation' || target.field === 'note' ? 2 : 1;

// Frase com tradução: só espaços conta como vazia (a mesma regra do servidor).
export const isTranslated = (item: { translation: string }) => item.translation.trim() !== '';

export const countTranslated = (sentences: readonly { translation: string }[]) => sentences.filter(isTranslated).length;

// Frases com tradução, nota ou marcação: o que "Dividir de novo" perderia. `marked`: alguma delas tem tempo.
export function lostByDividing(sentences: readonly (Timed & { translation: string; note: string })[]) {
  const lost = sentences.filter((item) => item.translation.trim() !== '' || item.note.trim() !== '' || isMarked(item));
  return { count: lost.length, marked: lost.some(isMarked) };
}

// O áudio da variante foi trocado nesta aba e a confirmação já valeu no servidor: os tempos dela sumiram lá, e aqui o
// mesmo. Só muda os tempos e o áudio de origem; o resto do que está na tela fica como estava.
export function withAudioReplaced(variants: VariantState[], variantId: string, audioFileId: string): VariantState[] {
  return variants.map((variant) =>
    variant.id === variantId
      ? {
          ...variant,
          audioFileId,
          sentences: variant.sentences.some((item) => item.startMs !== null || item.endMs !== null)
            ? variant.sentences.map(withoutTiming)
            : variant.sentences,
        }
      : variant,
  );
}

// A sugestão de tempos só vale sobre as mesmas frases: mesma ordem, texto e tempos (tradução e nota podem mudar).
export function sameTimingBase(before: readonly SentenceItem[], after: readonly SentenceItem[]): boolean {
  return (
    before.length === after.length &&
    before.every((item, index) => {
      const other = after[index];
      return (
        other?.key === item.key &&
        other.original === item.original &&
        other.startMs === item.startMs &&
        other.endMs === item.endMs
      );
    })
  );
}

export function applySuggestion(
  sentences: SentenceItem[],
  timings: readonly { index: number; startMs: number; endMs: number; doubtful: boolean }[],
): SentenceItem[] {
  const byIndex = new Map(timings.map((timing) => [timing.index, timing]));
  return sentences.map((item, index) => {
    const found = byIndex.get(index);
    if (found === undefined) return item;
    return { ...item, startMs: found.startMs, endMs: found.endMs, timing: found.doubtful ? 'check' : 'suggested' };
  });
}

// Apaga os tempos das frases que a sugestão preencheu (mesmo os ajustados depois) e nenhum outro.
export function undoSuggestion(sentences: SentenceItem[]): SentenceItem[] {
  return sentences.map((item) => (item.timing === undefined ? item : withoutTiming(item)));
}

// A marca "sugerida" não sobrevive aos tempos: sem os dois, uma marca à mão depois a herdaria.
export function dropOrphanTiming(variants: VariantState[]): VariantState[] {
  const orphan = (item: SentenceItem) => item.timing !== undefined && !isMarked(item);
  return variants.map((variant) =>
    variant.sentences.some(orphan)
      ? {
          ...variant,
          sentences: variant.sentences.map((item) => (orphan(item) ? { ...item, timing: undefined } : item)),
        }
      : variant,
  );
}

// A pessoa conferiu a frase (ouviu inteira ou ajustou). `heard`: o que ela conferiu; se o texto ou os tempos já mudaram,
// a marca fica. `confirmed` lembra que houve dúvida: é daí que sai o "Tudo conferido".
export function confirmTiming(
  sentences: SentenceItem[],
  key: string,
  heard: Timed & { original: string },
): SentenceItem[] {
  const index = sentences.findIndex((item) => item.key === key);
  const item = sentences[index];
  if (item?.timing !== 'check' || item.original !== heard.original) return sentences;
  if (item.startMs !== heard.startMs || item.endMs !== heard.endMs) return sentences;
  return sentences.map((other, at) => (at === index ? { ...other, timing: 'confirmed' } : other));
}

// A próxima frase a conferir depois de `after` (volta ao começo no fim da lista); -1 se não há.
export function nextToCheck(sentences: readonly SentenceItem[], after: number): number {
  const total = sentences.length;
  for (let step = 1; step <= total; step += 1) {
    const index = (((after + step) % total) + total) % total;
    if (sentences[index]?.timing === 'check') return index;
  }
  return -1;
}

// A próxima frase sem tradução depois de `after` (volta ao começo no fim da lista); -1 se todas têm.
export function nextUntranslated(sentences: readonly { translation: string }[], after: number): number {
  const total = sentences.length;
  for (let step = 1; step <= total; step += 1) {
    const index = (((after + step) % total) + total) % total;
    if (sentences[index] !== undefined && !isTranslated(sentences[index])) return index;
  }
  return -1;
}

const thousands = (value: number) => value.toLocaleString('pt-BR');

export const NOT_DIVIDED = 'Divida o texto em frases antes de salvar.';

export function toInput(values: EditorValues, base: { id: string; revision: number }): SaveTextInput {
  return {
    id: base.id,
    revision: base.revision,
    title: values.title,
    sourceUrl: values.sourceUrl,
    language: values.language,
    translationLanguage: values.translationLanguage,
    notes: values.notes,
    tags: values.tags,
    variants: values.variants.map((variant) => ({
      ...(variant.id === undefined ? {} : { id: variant.id }),
      audioFileId: variant.audioFileId,
      label: variant.label,
      fullTranslation: variant.fullTranslation,
      sentences: variant.sentences.map((item) => ({
        ...(item.id === undefined ? {} : { id: item.id }),
        original: item.original,
        endsParagraph: item.endsParagraph,
        translation: item.translation,
        note: item.note,
        startMs: item.startMs,
        endMs: item.endMs,
      })),
    })),
  };
}

export type Validation = { ok: true; input: SaveTextInput } | { ok: false; errors: EditorErrors; focus: FocusTarget };

// Junta a tag que ficou digitada e não foi adicionada: ela entra no Salvar em vez de se perder.
export function withPendingTag(values: EditorValues, normalize: (raw: string) => string): EditorValues {
  const tag = normalize(values.tagDraft);
  if (values.tagDraft.trim() === '') return values;
  const tags = tag === '' || values.tags.includes(tag) ? values.tags : [...values.tags, tag];
  return { ...values, tags, tagDraft: '' };
}

// Aplica a frase em edição: ela entra no Salvar em vez de se perder. Sem mudança no texto, as variantes são as mesmas.
export function withPendingSentence(values: EditorValues): EditorValues {
  const draft = values.sentenceDraft;
  if (draft === null) return values;
  const cleared = { ...values, sentenceDraft: null };
  const variant = values.variants.find((item) => item.key === draft.variantKey);
  const index = variant?.sentences.findIndex((item) => item.key === draft.sentenceKey) ?? -1;
  if (variant === undefined || index === -1) return cleared;
  const { sentences } = editAt(variant.sentences, index, draft.text);
  if (sentences[index]?.original === variant.sentences[index]?.original) return cleared;
  return {
    ...cleared,
    variants: values.variants.map((item) => (item === variant ? { ...variant, sentences } : item)),
  };
}

export function validate(values: EditorValues, base: { id: string; revision: number }): Validation {
  const errors: EditorErrors = { variants: {} };
  let focus: FocusTarget | undefined;
  const mark = (target: FocusTarget) => {
    focus ??= target;
  };
  const variantError = (key: string) => {
    const entry = errors.variants[key] ?? {};
    errors.variants[key] = entry;
    return entry;
  };

  const parsed = saveTextInput.safeParse(toInput(values, base));
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [first, second, third] = issue.path;
      if (first === 'title') {
        errors.title ??= issue.message;
        mark({ field: 'title' });
      } else if (first === 'sourceUrl') {
        errors.sourceUrl ??= issue.message;
        mark({ field: 'sourceUrl' });
      } else if (first === 'notes') {
        errors.notes ??= issue.message;
        mark({ field: 'notes' });
      } else if (first === 'tags') {
        errors.tags ??= issue.message;
        mark({ field: 'tagDraft' });
      } else if (first === 'translationLanguage' || first === 'language') {
        errors.translationLanguage ??= issue.message;
      } else if (first === 'variants' && typeof second === 'number') {
        const variant = values.variants[second];
        if (variant === undefined) continue;
        const entry = variantError(variant.key);
        if (third === 'label') {
          entry.label ??= issue.message;
          mark({ field: 'variantLabel', variantKey: variant.key });
        } else if (third === 'fullTranslation') {
          const length = normalizeMultiline(variant.fullTranslation).length;
          entry.fullTranslation ??= `A tradução completa passa de ${thousands(FULL_TRANSLATION_MAX)} caracteres (${thousands(length)}).`;
          mark({ field: 'fullTranslation', variantKey: variant.key });
        } else if (
          third === 'sentences' &&
          typeof issue.path[3] === 'number' &&
          (issue.path[4] === 'translation' || issue.path[4] === 'note')
        ) {
          const item = variant.sentences[issue.path[3]];
          if (item === undefined) continue;
          const field = issue.path[4];
          const fields = entry.fields ?? {};
          entry.fields = fields;
          const slot = fields[item.key] ?? {};
          fields[item.key] = slot;
          if (field === 'translation') {
            slot.translation ??= `A tradução passa de ${thousands(TRANSLATION_MAX)} caracteres (${thousands(normalizeTranslation(item.translation).length)}).`;
          } else {
            slot.note ??= `A nota passa de ${thousands(SENTENCE_NOTE_MAX)} caracteres (${thousands(normalizeMultiline(item.note).length)}).`;
          }
          mark({ field, variantKey: variant.key, sentenceKey: item.key });
        } else {
          entry.sentences ??= issue.message;
          mark({ field: 'variantSentences', variantKey: variant.key });
        }
      } else {
        errors.form ??= issue.message;
      }
    }
  }
  // Fora do esquema: o texto que ainda não foi dividido não pode ser salvo.
  for (const variant of values.variants) {
    if (needsDivision(variant)) {
      variantError(variant.key).text = NOT_DIVIDED;
      mark({ field: 'variantText', variantKey: variant.key });
    }
  }
  if (focus !== undefined) return { ok: false, errors, focus };
  if (!parsed.success) return { ok: false, errors, focus: { field: 'title' } };
  return { ok: true, input: toInput(values, base) };
}

// Salvar confirma as sugestões que foram enviadas: a marca some só das frases que estavam marcadas, com a mesma
// tradução, no que foi enviado. Sugestão feita enquanto o envio estava no ar fica marcada.
export function clearSuggestions(variants: VariantState[], sent: readonly VariantState[]): VariantState[] {
  const confirmed = new Map<string, string>();
  for (const variant of sent) {
    for (const item of variant.sentences) if (item.suggested === true) confirmed.set(item.key, item.translation);
  }
  const isConfirmed = (item: SentenceItem) => item.suggested === true && confirmed.get(item.key) === item.translation;
  return variants.map((variant) =>
    variant.sentences.some(isConfirmed)
      ? {
          ...variant,
          sentences: variant.sentences.map((item) => (isConfirmed(item) ? { ...item, suggested: false } : item)),
        }
      : variant,
  );
}

// A resposta do servidor traz os IDs de variantes e frases na ordem em que foram enviadas. Aplica-os na tela
// de agora casando pela chave local, sem tocar no resto: o que foi digitado durante o envio fica como está.
// `discarded` são as variantes (pelo ID gravado) cujos tempos o servidor não guardou por serem de outro áudio: os
// tempos enviados saem da tela e a variante guarda o aviso, junto do áudio atual que o servidor informou.
export function applyServerIds(
  current: EditorValues,
  sent: EditorValues,
  saved: TextDocument,
  discarded: readonly string[] = [],
): EditorValues {
  const variantIds = new Map<string, string>();
  const audioIds = new Map<string, string | null>();
  const sentenceIds = new Map<string, string>();
  const droppedKeys = new Set<string>();
  const droppedVariants = new Set<string>();
  sent.variants.forEach((variant, index) => {
    const document = saved.variants[index];
    if (document === undefined) return;
    variantIds.set(variant.key, document.id);
    audioIds.set(variant.key, document.audioFileId);
    if (discarded.includes(document.id)) {
      droppedVariants.add(variant.key);
      for (const item of variant.sentences) droppedKeys.add(item.key);
    }
    variant.sentences.forEach((item, position) => {
      const savedSentence = document.sentences[position];
      if (savedSentence !== undefined) sentenceIds.set(item.key, savedSentence.id);
    });
  });
  return {
    ...current,
    variants: current.variants.map((variant) => ({
      ...variant,
      id: variantIds.get(variant.key) ?? variant.id,
      audioFileId: audioIds.has(variant.key) ? (audioIds.get(variant.key) ?? null) : variant.audioFileId,
      ...(droppedVariants.has(variant.key) ? { timingsDiscarded: true } : {}),
      sentences: variant.sentences.map((item) => ({
        ...item,
        id: sentenceIds.get(item.key) ?? item.id,
        ...(droppedKeys.has(item.key) ? { startMs: null, endMs: null, timing: undefined } : {}),
      })),
    })),
  };
}
