import { useForm } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useRef, useState } from 'react';
import { normalizeTag } from '@/domain/tags';
import type { TextDocument } from '@/domain/texts';
import {
  applyServerIds,
  type EditorErrors,
  type EditorSource,
  type FocusTarget,
  sourceId,
  type VariantErrors,
  type VariantState,
  validate,
  valuesFromSource,
  withPendingTag,
} from './editor-model';
import { textKeys } from './queries';
import { saveText } from './texts.server';

type Meta = {
  dirty: boolean;
  saving: boolean;
  failed: boolean;
  // Já houve um Salvar (ou o texto veio do servidor): o rodapé diz "Salvo" em vez de "Nada salvo ainda".
  hasSaved: boolean;
  revision: number;
  number: number | null;
};

type Action =
  | { type: 'edit' }
  | { type: 'saveStart' }
  | { type: 'saved'; clean: boolean; revision: number; number: number }
  | { type: 'failed' };

function reducer(state: Meta, action: Action): Meta {
  switch (action.type) {
    case 'edit':
      // Digitar não redesenha a tela quando ela já está "Mudanças não salvas".
      return state.dirty && !state.failed ? state : { ...state, dirty: true, failed: false };
    case 'saveStart':
      return { ...state, saving: true, failed: false };
    case 'saved':
      return {
        ...state,
        saving: false,
        failed: false,
        hasSaved: true,
        dirty: !action.clean,
        revision: action.revision,
        number: action.number,
      };
    case 'failed':
      return { ...state, saving: false, failed: true };
  }
}

export type SaveStatus = 'nothing' | 'dirty' | 'saving' | 'saved' | 'failed';

export const STATUS_LABELS: Record<SaveStatus, string> = {
  nothing: 'Nada salvo ainda',
  dirty: 'Mudanças não salvas',
  saving: 'Salvando…',
  saved: 'Salvo',
  failed: 'Não foi possível salvar',
};

const EMPTY_ERRORS: EditorErrors = { variants: {} };

export const focusId = (target: FocusTarget): string => {
  switch (target.field) {
    case 'title':
      return 'text-title';
    case 'sourceUrl':
      return 'text-source';
    case 'notes':
      return 'text-notes';
    case 'tagDraft':
      return 'text-tag';
    case 'variantText':
      return 'variant-text';
    case 'variantLabel':
      return `variant-tab-${target.variantKey}`;
    case 'variantSentences':
      return 'variant-region';
  }
};

function mergeTags(known: readonly string[], used: readonly string[]): string[] {
  return [...new Set([...known, ...used])].sort((a, b) => a.localeCompare(b));
}

export function useTextEditor({ source, onSaved }: { source: EditorSource; onSaved?: (text: TextDocument) => void }) {
  const queryClient = useQueryClient();
  const [textId] = useState(() => sourceId(source));
  const [initial] = useState(() => valuesFromSource(source));
  const form = useForm({ defaultValues: initial });
  const [meta, dispatch] = useReducer(reducer, {
    dirty: false,
    saving: false,
    failed: false,
    hasSaved: source.kind === 'edit',
    revision: source.kind === 'edit' ? source.text.revision : 0,
    number: source.kind === 'edit' ? source.text.number : null,
  });
  const [errors, setErrors] = useState<EditorErrors>(EMPTY_ERRORS);
  const [currentKey, setCurrentKey] = useState(() => initial.variants[0]?.key ?? '');
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget; n: number } | undefined>();
  // Conta as mudanças feitas pela pessoa, sem redesenhar: o envio compara antes e depois para saber se algo mudou
  // enquanto a resposta não chegava.
  const edits = useRef(0);
  const inFlight = useRef(false);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  useEffect(() => {
    if (focusRequest === undefined) return;
    document.getElementById(focusId(focusRequest.target))?.focus();
  }, [focusRequest]);

  function requestFocus(target: FocusTarget) {
    if ('variantKey' in target) setCurrentKey(target.variantKey);
    setFocusRequest((previous) => ({ target, n: (previous?.n ?? 0) + 1 }));
  }

  // Toda mudança feita pela pessoa passa por aqui (e só ela): mudanças do servidor não contam.
  function markEdited(field?: keyof EditorErrors) {
    edits.current += 1;
    dispatch({ type: 'edit' });
    if (field !== undefined && errors[field] !== undefined)
      setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  function clearVariantError(variantKey: string, field: keyof VariantErrors) {
    const entry = errors.variants[variantKey];
    if (entry?.[field] === undefined) return;
    setErrors((previous) => ({
      ...previous,
      variants: { ...previous.variants, [variantKey]: { ...previous.variants[variantKey], [field]: undefined } },
    }));
  }

  // `silent`: mudança de modo da tela que não altera o conteúdo.
  function updateVariants(update: (variants: VariantState[]) => VariantState[], options?: { silent?: boolean }) {
    form.setFieldValue('variants', update(form.state.values.variants));
    if (options?.silent !== true) markEdited();
  }

  function updateVariant(
    variantKey: string,
    update: (variant: VariantState) => VariantState,
    options?: { silent?: boolean },
  ) {
    updateVariants(
      (variants) => variants.map((variant) => (variant.key === variantKey ? update(variant) : variant)),
      options,
    );
  }

  function cacheSaved(text: TextDocument) {
    const found = { status: 'found' as const, text };
    const previous = queryClient.getQueryData<{ userTags?: string[] }>(textKeys.detail(text.id));
    queryClient.setQueryData(textKeys.detail(text.id), {
      ...found,
      userTags: mergeTags(previous?.userTags ?? [], text.tags),
    });
    queryClient.setQueryData<{ userTags: string[] } | undefined>(textKeys.newData(), (data) =>
      data === undefined ? data : { ...data, userTags: mergeTags(data.userTags, text.tags) },
    );
    void queryClient.invalidateQueries({ queryKey: textKeys.list() });
  }

  async function save() {
    if (inFlight.current) return;
    const withTag = withPendingTag(form.state.values, normalizeTag);
    if (withTag !== form.state.values) {
      form.setFieldValue('tags', withTag.tags);
      form.setFieldValue('tagDraft', '');
    }
    const result = validate(withTag, { id: textId, revision: meta.revision });
    if (!result.ok) {
      setErrors(result.errors);
      requestFocus(result.focus);
      return;
    }
    setErrors(EMPTY_ERRORS);
    inFlight.current = true;
    const startEdits = edits.current;
    dispatch({ type: 'saveStart' });
    try {
      const response = await saveText({ data: result.input });
      if (response.status !== 'saved') {
        dispatch({ type: 'failed' });
        return;
      }
      form.setFieldValue('variants', applyServerIds(form.state.values, withTag, response.text).variants);
      dispatch({
        type: 'saved',
        clean: edits.current === startEdits,
        revision: response.text.revision,
        number: response.text.number,
      });
      cacheSaved(response.text);
      onSavedRef.current?.(response.text);
    } catch {
      dispatch({ type: 'failed' });
    } finally {
      inFlight.current = false;
    }
  }

  const status: SaveStatus = meta.saving
    ? 'saving'
    : meta.failed
      ? 'failed'
      : meta.dirty
        ? 'dirty'
        : meta.hasSaved
          ? 'saved'
          : 'nothing';

  return {
    form,
    textId,
    meta,
    status,
    errors,
    currentKey,
    setCurrentKey,
    markEdited,
    clearVariantError,
    updateVariants,
    updateVariant,
    save,
  };
}
