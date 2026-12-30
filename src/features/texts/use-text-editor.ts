import { useForm, useStore } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useRef, useState } from 'react';
import { MARK_OFFSET_DEFAULT } from '@/domain/settings';
import { normalizeTag } from '@/domain/tags';
import type { TextDocument } from '@/domain/texts';
import { getPlayer } from '@/shared/audio/player';
import { textEntityKeys } from '@/shared/lib/text-keys';
import { useTypedBeforeHydration } from '@/shared/lib/use-typed-before-hydration';
import { wordKeys } from '@/shared/lib/word-keys';
import {
  applyServerIds,
  clearSuggestions,
  dropOrphanTiming,
  type EditorErrors,
  type EditorSource,
  type FocusTarget,
  NOT_DIVIDED,
  needsDivision,
  type SentenceErrors,
  type Step,
  sourceId,
  stepOf,
  type VariantErrors,
  type VariantState,
  validate,
  valuesFromSource,
  withAudioReplaced,
  withPendingSentence,
  withPendingTag,
} from './editor-model';
import { textKeys, textQueryOptions } from './queries';
import { saveText } from './texts.server';

type CardsAtRisk = { sentenceIds: string[]; retry: SaveOptions & { revision: number } };

type Meta = {
  dirty: boolean;
  saving: boolean;
  failed: boolean;
  // Outra aba salvou antes: a revisão do servidor, enquanto o aviso está aberto.
  conflict: number | null;
  // O servidor não gravou porque frases que saíram do texto têm card: o que repetir se a pessoa confirmar.
  cardsAtRisk: CardsAtRisk | null;
  // Outra aba apagou o texto: o conteúdo fica na tela, mas não há mais onde salvar.
  deleted: boolean;
  // Já houve um Salvar (ou o texto veio do servidor): o rodapé diz "Salvo" em vez de "Nada salvo ainda".
  hasSaved: boolean;
  revision: number;
  number: number | null;
  // Quantas vezes o texto do servidor tomou o lugar do que estava na tela.
  loads: number;
};

type Action =
  | { type: 'edit' }
  | { type: 'saveStart' }
  | { type: 'saved'; clean: boolean; revision: number; number: number }
  | { type: 'failed' }
  | { type: 'conflict'; revision: number }
  | { type: 'deleted' }
  | ({ type: 'cardsAtRisk' } & CardsAtRisk)
  | { type: 'cardsDismissed' }
  | { type: 'loaded'; revision: number; number: number };

function reducer(state: Meta, action: Action): Meta {
  switch (action.type) {
    case 'edit':
      // Digitar não redesenha a tela quando ela já está "Mudanças não salvas".
      return state.dirty && !state.failed ? state : { ...state, dirty: true, failed: false };
    case 'saveStart':
      return { ...state, saving: true, failed: false, conflict: null, cardsAtRisk: null };
    case 'saved':
      return {
        ...state,
        saving: false,
        failed: false,
        conflict: null,
        hasSaved: true,
        dirty: !action.clean,
        revision: action.revision,
        number: action.number,
      };
    case 'failed':
      return { ...state, saving: false, failed: true };
    case 'conflict':
      return { ...state, saving: false, failed: false, dirty: true, conflict: action.revision };
    case 'deleted':
      return { ...state, saving: false, failed: false, dirty: true, conflict: null, deleted: true, cardsAtRisk: null };
    case 'cardsAtRisk':
      return {
        ...state,
        saving: false,
        failed: false,
        dirty: true,
        cardsAtRisk: { sentenceIds: action.sentenceIds, retry: action.retry },
      };
    case 'cardsDismissed':
      return { ...state, cardsAtRisk: null };
    case 'loaded':
      return {
        ...state,
        cardsAtRisk: null,
        saving: false,
        failed: false,
        conflict: null,
        hasSaved: true,
        dirty: false,
        revision: action.revision,
        number: action.number,
        loads: state.loads + 1,
      };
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
    case 'fullTranslation':
      return 'full-translation';
    case 'translation':
      return `translation-${target.sentenceKey}`;
    case 'note':
      return `note-${target.sentenceKey}`;
  }
};

function mergeTags(known: readonly string[], used: readonly string[]): string[] {
  return [...new Set([...known, ...used])].sort((a, b) => a.localeCompare(b));
}

// `then` roda quando o texto é gravado, também na repetição depois do aviso de cards.
// `stillWanted` diz, a quem vai levar ao `next`, se a pessoa não escolheu outro passo depois de pedir.
export type SaveOptions = { next?: Step; stillWanted?: () => boolean; finish?: boolean; then?: () => void };

// O que o Salvar diz a quem o pediu: para onde "Próximo" leva, se era "Concluir" e se nada mudou na tela durante a espera.
export type SavedOptions = { next: Step | null; stillWanted?: () => boolean; finish: boolean; clean: boolean };

type EditorOptions = {
  source: EditorSource;
  onSaved?: (text: TextDocument, options: SavedOptions) => void;
  // O passo aberto e o pedido para trocar: o Salvar leva a pessoa ao passo do campo com erro.
  step: Step;
  onStepChange: (step: Step) => void;
  // A variante que a URL pediu (o id do servidor): abre nela; um id que não existe abre a primeira.
  initialVariantId?: string | undefined;
  // O servidor já não tem este texto (apagado em outra aba): o que está na tela fica.
  removed?: boolean | undefined;
};

export function useTextEditor({ source, onSaved, step, onStepChange, initialVariantId, removed }: EditorOptions) {
  const queryClient = useQueryClient();
  const [textId] = useState(() => sourceId(source));
  const [initial] = useState(() => valuesFromSource(source));
  // Os valores de partida moram no estado: o useForm os reaplica a cada desenho e voltaria ao inicial.
  const [defaults, setDefaults] = useState(initial);
  const form = useForm({ defaultValues: defaults });
  // Variantes que o servidor tem: o que sumiu depois de um Salvar tem o áudio apagado, e o player o esquece.
  const serverVariantIds = useRef<string[]>(
    source.kind === 'edit' ? source.text.variants.map((variant) => variant.id) : [],
  );
  const [meta, dispatch] = useReducer(reducer, {
    loads: 0,
    dirty: false,
    saving: false,
    failed: false,
    conflict: null,
    cardsAtRisk: null,
    deleted: false,
    hasSaved: source.kind === 'edit',
    revision: source.kind === 'edit' ? source.text.revision : 0,
    number: source.kind === 'edit' ? source.text.number : null,
  });
  // O idioma da tradução que o servidor tem (ou o de abertura, num texto novo): o aviso do passo 1 compara com ele.
  const [savedTranslationLanguage, setSavedTranslationLanguage] = useState(initial.translationLanguage);
  const [errors, setErrors] = useState<EditorErrors>(EMPTY_ERRORS);
  const [currentKey, setCurrentKey] = useState(
    () =>
      (initialVariantId === undefined ? undefined : initial.variants.find((variant) => variant.id === initialVariantId))
        ?.key ??
      initial.variants[0]?.key ??
      '',
  );
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget; n: number } | undefined>();
  // Conta as mudanças feitas pela pessoa, sem redesenhar: o envio compara antes e depois para saber se algo mudou
  // enquanto a resposta não chegava.
  const edits = useRef(0);
  const inFlight = useRef(false);
  // Áudios trocados (confirmados) enquanto um Salvar estava no ar: a resposta dele traz o áudio de antes da troca.
  const replacedWhileSaving = useRef(new Map<string, string>());
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const stepRef = useRef(step);
  stepRef.current = step;
  const onStepChangeRef = useRef(onStepChange);
  onStepChangeRef.current = onStepChange;
  const handledFocus = useRef(0);

  useEffect(() => {
    if (removed === true) dispatch({ type: 'deleted' });
  }, [removed]);

  // A frase em edição diferente da original já é mudança não salva.
  const draftDirty = useStore(
    form.store,
    (state) => withPendingSentence(state.values).variants !== state.values.variants,
  );
  const dirty = meta.dirty || draftDirty;

  // Depois da troca de passo o campo ainda não existe: o efeito volta a tentar quando o passo muda.
  useEffect(() => {
    if (focusRequest === undefined || handledFocus.current === focusRequest.n) return;
    const element = document.getElementById(focusId(focusRequest.target));
    if (element === null) {
      if (step === stepOf(focusRequest.target)) handledFocus.current = focusRequest.n;
      return;
    }
    handledFocus.current = focusRequest.n;
    element.focus();
  }, [focusRequest, step]);

  function requestFocus(target: FocusTarget) {
    if ('variantKey' in target) setCurrentKey(target.variantKey);
    if (stepOf(target) !== stepRef.current) onStepChangeRef.current(stepOf(target));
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
    form.setFieldValue('variants', dropOrphanTiming(update(form.state.values.variants)));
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

  function clearSentenceError(variantKey: string, sentenceKey: string, field: keyof SentenceErrors) {
    if (errors.variants[variantKey]?.fields?.[sentenceKey]?.[field] === undefined) return;
    setErrors((previous) => {
      const entry = previous.variants[variantKey];
      const fields = { ...entry?.fields, [sentenceKey]: { ...entry?.fields?.[sentenceKey], [field]: undefined } };
      return { ...previous, variants: { ...previous.variants, [variantKey]: { ...entry, fields } } };
    });
  }

  function applySentenceDraft() {
    const values = form.state.values;
    const next = withPendingSentence(values);
    if (next === values) return;
    form.setFieldValue('sentenceDraft', null);
    if (next.variants === values.variants) return;
    form.setFieldValue('variants', next.variants);
    markEdited();
  }

  function startSentenceEdit(variantKey: string, sentenceKey: string, text: string) {
    applySentenceDraft();
    form.setFieldValue('sentenceDraft', { variantKey, sentenceKey, text });
  }

  function typeSentenceDraft(text: string) {
    const draft = form.state.values.sentenceDraft;
    if (draft === null) return;
    form.setFieldValue('sentenceDraft', { ...draft, text });
    // Conta a mudança sem redesenhar: a resposta de um envio no ar não se diz limpa.
    edits.current += 1;
  }

  function discardSentenceDraft() {
    form.setFieldValue('sentenceDraft', null);
  }

  // Texto colado que ainda não virou frases não deixa ir ao passo 2: mostra o aviso da 1.2 e leva ao campo.
  function checkDivided(): boolean {
    const pending = form.state.values.variants.filter(needsDivision);
    const first = pending[0];
    if (first === undefined) return true;
    setErrors((previous) => ({
      ...previous,
      variants: {
        ...previous.variants,
        ...Object.fromEntries(
          pending.map((variant) => [variant.key, { ...previous.variants[variant.key], text: NOT_DIVIDED }]),
        ),
      },
    }));
    requestFocus({ field: 'variantText', variantKey: first.key });
    return false;
  }

  function syncPlayer(text: TextDocument) {
    const ids = text.variants.map((variant) => variant.id);
    const player = getPlayer();
    player?.forget(serverVariantIds.current.filter((id) => !ids.includes(id)));
    // Título ou nome podem ter mudado; a reprodução segue, só o que a tela mostra se atualiza.
    player?.refresh(ids);
    serverVariantIds.current = ids;
  }

  function cacheSaved(text: TextDocument) {
    syncPlayer(text);
    const previous = queryClient.getQueryData<{ userTags?: string[]; markOffsetMs?: number }>(textKeys.detail(text.id));
    const fresh = queryClient.getQueryData<{ markOffsetMs?: number }>(textKeys.newData());
    queryClient.setQueryData(textKeys.detail(text.id), {
      status: 'found' as const,
      text,
      userTags: mergeTags(previous?.userTags ?? [], text.tags),
      markOffsetMs: previous?.markOffsetMs ?? fresh?.markOffsetMs ?? MARK_OFFSET_DEFAULT,
    });
    queryClient.setQueryData<{ userTags: string[] } | undefined>(textKeys.newData(), (data) =>
      data === undefined ? data : { ...data, userTags: mergeTags(data.userTags, text.tags) },
    );
    // Só a visão de estudo: a raiz inteira apagaria o que acabou de ser gravado na visão de edição.
    void queryClient.invalidateQueries({ queryKey: textEntityKeys.study(text.id) });
    // As palavras deste texto e as contas do dicionário mudaram: sem retrato velho na próxima tela.
    queryClient.removeQueries({ queryKey: wordKeys.all });
    void queryClient.invalidateQueries({ queryKey: textKeys.list() });
    void queryClient.invalidateQueries({ queryKey: textKeys.searches() });
    // Variante apagada leva o áudio junto: a consulta de áudios se refaz.
    void queryClient.invalidateQueries({ queryKey: textKeys.audios(text.id) });
  }

  // Devolve o texto gravado, ou `null` quando nada foi gravado (erro, conflito, apagado ou envio em andamento).
  async function save(
    options: SaveOptions & { revision?: number; cardsAcknowledged?: string[] } = {},
  ): Promise<TextDocument | null> {
    const revision = options.revision ?? meta.revision;
    if (inFlight.current) return null;
    applySentenceDraft();
    const withTag = withPendingTag(form.state.values, normalizeTag);
    if (withTag !== form.state.values) {
      form.setFieldValue('tags', withTag.tags);
      form.setFieldValue('tagDraft', '');
    }
    const result = validate(withTag, { id: textId, revision });
    if (!result.ok) {
      setErrors(result.errors);
      requestFocus(result.focus);
      return null;
    }
    setErrors(EMPTY_ERRORS);
    inFlight.current = true;
    const startEdits = edits.current;
    dispatch({ type: 'saveStart' });
    try {
      const { cardsAcknowledged, ...retry } = options;
      const response = await saveText({
        data: cardsAcknowledged === undefined ? result.input : { ...result.input, cardsAcknowledged },
      });
      if (response.status === 'cards-at-risk') {
        dispatch({ type: 'cardsAtRisk', sentenceIds: response.sentenceIds, retry: { ...retry, revision } });
        return null;
      }
      if (response.status === 'conflict') {
        dispatch({ type: 'conflict', revision: response.currentRevision });
        return null;
      }
      if (response.status === 'not-found' && revision > 0) {
        dispatch({ type: 'deleted' });
        return null;
      }
      if (response.status !== 'saved') {
        dispatch({ type: 'failed' });
        return null;
      }
      const applied = clearSuggestions(
        applyServerIds(form.state.values, withTag, response.text, response.timingsDiscarded).variants,
        withTag.variants,
      );
      form.setFieldValue(
        'variants',
        [...replacedWhileSaving.current].reduce(
          (variants, [variantId, audioFileId]) => withAudioReplaced(variants, variantId, audioFileId),
          applied,
        ),
      );
      const clean = edits.current === startEdits;
      dispatch({
        type: 'saved',
        clean,
        revision: response.text.revision,
        number: response.text.number,
      });
      setSavedTranslationLanguage(response.text.translationLanguage);
      cacheSaved(response.text);
      const { next = null, stillWanted } = options;
      onSavedRef.current?.(response.text, {
        next,
        ...(stillWanted && { stillWanted }),
        finish: options.finish === true,
        clean,
      });
      options.then?.();
      return response.text;
    } catch {
      dispatch({ type: 'failed' });
      return null;
    } finally {
      inFlight.current = false;
      replacedWhileSaving.current.clear();
    }
  }

  // O envio de um áudio novo foi confirmado nesta aba: os tempos da variante sumiram no servidor e o áudio de origem é
  // o novo. Não é uma mudança da pessoa (não suja o documento) nem um aviso de outra aba: a revisão do texto não mudou.
  function audioReplaced(variantId: string, audioFileId: string) {
    if (inFlight.current) replacedWhileSaving.current.set(variantId, audioFileId);
    form.setFieldValue('variants', withAudioReplaced(form.state.values.variants, variantId, audioFileId));
  }

  // "Entendi" no aviso de áudio trocado em outra aba.
  function dismissTimingsNotice(variantKey: string) {
    form.setFieldValue(
      'variants',
      form.state.values.variants.map((variant) =>
        variant.key === variantKey ? { ...variant, timingsDiscarded: undefined } : variant,
      ),
    );
  }

  // "Salvar a minha": reenvia o que está na tela sobre a revisão que o servidor tem agora.
  function saveMine() {
    if (meta.conflict !== null) void save({ revision: meta.conflict });
  }

  // "Salvar" no aviso de cards: repete o mesmo envio, agora dizendo quais cards a pessoa aceitou perder.
  function confirmCards() {
    if (meta.cardsAtRisk === null) return;
    const { sentenceIds, retry } = meta.cardsAtRisk;
    void save({ ...retry, cardsAcknowledged: sentenceIds });
  }

  // "Voltar ao texto": nada foi gravado e o documento continua sujo.
  function dismissCards() {
    dispatch({ type: 'cardsDismissed' });
  }

  // Troca o que está na tela pelo texto do servidor.
  function showServerText(text: TextDocument) {
    syncPlayer(text);
    const values = valuesFromSource({ kind: 'edit', text });
    setDefaults(values);
    setSavedTranslationLanguage(values.translationLanguage);
    form.reset(values);
    setCurrentKey(values.variants[0]?.key ?? '');
    setErrors(EMPTY_ERRORS);
    // Conta como mudança do servidor, não da pessoa, mas invalida um envio que ainda esteja no ar.
    edits.current += 1;
    dispatch({ type: 'loaded', revision: text.revision, number: text.number });
  }

  // Voltar e avançar rápido cancela a saída da tela e o editor segue montado, mas o loader traz uma revisão mais
  // nova (outra aba salvou). Sem mudanças não salvas a tela acompanha o servidor; com elas, o digitado fica e o
  // próximo Salvar cai no aviso de outra aba, pela revisão velha.
  const serverText = source.kind === 'edit' ? source.text : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: só reage a uma revisão nova do servidor ou ao fim do envio/edição
  useEffect(() => {
    if (serverText === undefined || serverText.revision <= meta.revision) return;
    if (dirty || meta.saving || inFlight.current) return;
    showServerText(serverText);
  }, [serverText, meta.revision, dirty, meta.saving]);

  // "Carregar a versão salva": descarta o que está na tela e mostra o que o servidor tem.
  async function loadSaved() {
    try {
      const result = await queryClient.fetchQuery({ ...textQueryOptions(textId), staleTime: 0 });
      if (result.status === 'not-found') {
        dispatch({ type: 'deleted' });
        return;
      }
      if (result.status !== 'found') {
        dispatch({ type: 'failed' });
        return;
      }
      showServerText(result.text);
      queryClient.setQueryData(textKeys.detail(textId), result);
      void queryClient.invalidateQueries({ queryKey: textKeys.list() });
      void queryClient.invalidateQueries({ queryKey: textKeys.audios(textId) });
      // No passo 2 a pessoa fica onde está: o foco vai para o passo, não para o título (que levaria ao passo 1).
      if (stepRef.current !== 1)
        requestAnimationFrame(() => document.getElementById(`wizard-step-${stepRef.current}`)?.focus());
      else requestFocus({ field: 'title' });
    } catch {
      dispatch({ type: 'failed' });
    }
  }

  // O campo tem o `name` do valor; os das frases, o nome e a posição (a chave local muda do servidor para o navegador).
  useTypedBeforeHydration((name, value) => {
    const [field, position] = name.split('.');
    if (field === 'title' || field === 'sourceUrl' || field === 'notes' || field === 'tagDraft') {
      form.setFieldValue(field, value);
      markEdited();
    } else if (field === 'variantText') {
      updateVariant(currentKey, (variant) => ({ ...variant, text: value }));
    } else if (field === 'fullTranslation') {
      updateVariant(currentKey, (variant) => ({ ...variant, fullTranslation: value }));
    } else if (field === 'translation' || field === 'note') {
      updateVariant(currentKey, (variant) => ({
        ...variant,
        sentences: variant.sentences.map((item, index) =>
          index === Number(position) ? { ...item, [field]: value } : item,
        ),
      }));
    }
  });

  const status: SaveStatus = meta.saving
    ? 'saving'
    : meta.failed
      ? 'failed'
      : dirty
        ? 'dirty'
        : meta.hasSaved
          ? 'saved'
          : 'nothing';

  return {
    form,
    textId,
    savedTranslationLanguage,
    meta: { ...meta, dirty },
    status,
    errors,
    currentKey,
    setCurrentKey,
    markEdited,
    clearVariantError,
    clearSentenceError,
    stepRef,
    checkDivided,
    requestFocus,
    updateVariants,
    updateVariant,
    applySentenceDraft,
    startSentenceEdit,
    typeSentenceDraft,
    discardSentenceDraft,
    save,
    saveMine,
    confirmCards,
    dismissCards,
    loadSaved,
    audioReplaced,
    dismissTimingsNotice,
  };
}
