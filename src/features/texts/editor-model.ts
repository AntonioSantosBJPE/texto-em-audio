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
import type { TextDocument } from '@/domain/texts';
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
};

export type VariantState = {
  key: string;
  id?: string | undefined;
  label: string;
  fullTranslation: string;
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
};

export type EditorSource =
  | { kind: 'new'; id: string; language: Language; translationLanguage: Language }
  | { kind: 'edit'; text: TextDocument };

export const emptyVariant = (label = ''): VariantState => ({
  key: newId(),
  label,
  fullTranslation: '',
  mode: 'text',
  text: '',
  sentences: [],
});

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
      variants: [emptyVariant()],
    };
  }
  const { text } = source;
  return {
    title: text.title,
    sourceUrl: text.sourceUrl ?? '',
    language: text.language,
    translationLanguage: text.translationLanguage,
    notes: text.notes,
    tags: [...text.tags],
    tagDraft: '',
    variants: text.variants.map((variant) => ({
      key: newId(),
      id: variant.id,
      label: variant.label,
      fullTranslation: variant.fullTranslation,
      mode: variant.sentences.length > 0 ? 'list' : 'text',
      text: '',
      sentences: variant.sentences.map((item) => ({ key: newId(), ...item })),
    })),
  };
}

export const sourceId = (source: EditorSource) => (source.kind === 'new' ? source.id : source.text.id);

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
  return { sentences: mergeWithPrevious(items, index), focusKey: previous.key };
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
    { ...item, original: head.original, endsParagraph: head.endsParagraph },
    { key: newId(), original: tail.original, endsParagraph: tail.endsParagraph, translation: '', note: '' },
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

// A cópia leva só o conteúdo: variante e frases novas, sem ID, com chaves novas.
function cloneVariant(source: VariantState, label: string): VariantState {
  return {
    key: newId(),
    label,
    fullTranslation: source.fullTranslation,
    mode: source.mode,
    text: source.text,
    sentences: source.sentences.map((item) => ({
      key: newId(),
      original: item.original,
      endsParagraph: item.endsParagraph,
      translation: item.translation,
      note: item.note,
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

export type VariantErrors = { label?: string; text?: string; sentences?: string };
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
  | { field: 'variantText' | 'variantLabel' | 'variantSentences'; variantKey: string };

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
      label: variant.label,
      fullTranslation: variant.fullTranslation,
      sentences: variant.sentences.map((item) => ({
        ...(item.id === undefined ? {} : { id: item.id }),
        original: item.original,
        endsParagraph: item.endsParagraph,
        translation: item.translation,
        note: item.note,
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

// A resposta do servidor traz os IDs de variantes e frases na ordem em que foram enviadas. Aplica-os na tela
// de agora casando pela chave local, sem tocar no resto: o que foi digitado durante o envio fica como está.
export function applyServerIds(current: EditorValues, sent: EditorValues, saved: TextDocument): EditorValues {
  const variantIds = new Map<string, string>();
  const sentenceIds = new Map<string, string>();
  sent.variants.forEach((variant, index) => {
    const document = saved.variants[index];
    if (document === undefined) return;
    variantIds.set(variant.key, document.id);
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
      sentences: variant.sentences.map((item) => ({ ...item, id: sentenceIds.get(item.key) ?? item.id })),
    })),
  };
}
