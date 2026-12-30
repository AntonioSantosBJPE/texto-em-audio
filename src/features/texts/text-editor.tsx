import { useStore } from '@tanstack/react-form';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { type MutableRefObject, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { missingCount } from '@/domain/marking';
import { MARK_OFFSET_DEFAULT } from '@/domain/settings';
import type { TextDocument } from '@/domain/texts';
import { normalizeSourceUrl } from '@/domain/texts';
import { LanguageSelect } from '@/shared/components/language-select';
import { MiniPlayer } from '@/shared/components/mini-player';
import { retryQuery } from '@/shared/lib/query-retry';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Textarea } from '@/shared/ui/textarea';
import { textAudiosQueryOptions } from './audio-queries';
import { AudioStep, isUploading } from './audio-step';
import { CardsDialog } from './cards-dialog';
import { type EditorSource, needsDivision, type Step } from './editor-model';
import { FieldError, FieldLabel, STATUS_DOT, TOUCH } from './form-parts';
import { MARK_ENTER_ID } from './marking-block';
import { MarkingScreen } from './marking-screen';
import { TagsSection } from './tags-section';
import { EditorTitle } from './text-states';
import { TranslationStep } from './translation-step';
import { type UploadGuard, useAudioUploads } from './use-audio-uploads';
import { type SavedOptions, STATUS_LABELS, useTextEditor } from './use-text-editor';
import { useTimingSuggestion } from './use-timing-suggestion';
import { VariantsSection } from './variants-section';
import { WizardSteps } from './wizard-steps';

export type TextEditorProps = {
  source: EditorSource;
  // Tags já usadas pela pessoa (sugestões clicáveis).
  userTags: readonly string[];
  // Link de volta para Textos: é da rota (uma feature não importa o roteador na tela).
  crumb: ReactNode;
  // `next`: o passo para onde "Próximo" leva depois de gravar; `finish`: "Concluir" gravou e a pessoa volta à lista;
  // `clean`: nada mudou na tela enquanto a resposta não chegava.
  onSaved?: (text: TextDocument, options: SavedOptions) => void;
  // "Concluir" com tudo gravado: a rota leva de volta à lista.
  onFinish?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  // Há envio de áudio em andamento? A rota lê daqui ao sair do texto (como lê `dirty`).
  uploadGuard?: MutableRefObject<UploadGuard>;
  // O passo vem da URL (a rota); sem ele, a tela guarda o passo sozinha.
  step?: Step;
  onStepChange?: (step: Step, options?: { replace?: boolean }) => void;
  // O modo de marcar (a URL tem `modo=marcar`); quem muda é a rota.
  marking?: boolean;
  // `replace`: a URL não pedia um modo que vale (sem áudio, sem frases ou tudo marcado): troca a entrada em vez de empilhar.
  onMarkingChange?: (marking: boolean, options?: { replace?: boolean }) => void;
  // Desconto do toque (Ajustes), em ms.
  markOffsetMs?: number | undefined;
  // A variante aberta, pela URL (`?variante=`): `variantId` é o que a URL pede ao entrar; `onVariantChange` recebe o que a
  // URL deve passar a dizer (`undefined` na primeira variante) quando a pessoa troca de aba ou o pedido não valia.
  variantId?: string | undefined;
  onVariantChange?: (variantId: string | undefined) => void;
  // O texto foi apagado em outra aba: a tela fica, com o aviso.
  removed?: boolean | undefined;
};

export function TextEditor({
  source,
  userTags,
  crumb,
  onSaved,
  onFinish,
  onDirtyChange,
  uploadGuard,
  step,
  onStepChange,
  marking = false,
  onMarkingChange,
  markOffsetMs = MARK_OFFSET_DEFAULT,
  variantId: requestedVariantId,
  onVariantChange,
  removed,
}: TextEditorProps) {
  const [localStep, setLocalStep] = useState<Step>(1);
  const requested = step ?? localStep;
  const changeStep = (next: Step, options?: { replace?: boolean }) => {
    if (onStepChange === undefined) setLocalStep(next);
    else onStepChange(next, options);
  };
  const editor = useTextEditor({
    source,
    step: requested,
    onStepChange: changeStep,
    initialVariantId: requestedVariantId,
    removed,
    onSaved: (text, options) => {
      onSaved?.(text, options);
      if (options.finish && options.clean) onFinish?.();
      if (options.next !== null && options.stillWanted?.() !== false && onStepChange === undefined)
        setLocalStep(options.next);
    },
  });
  const { form, meta, status, errors } = editor;
  const isNew = !meta.hasSaved && source.kind === 'new';
  const onAudioReplaced = useStableCallback(editor.audioReplaced);
  const uploads = useAudioUploads(editor.textId, onAudioReplaced);
  if (uploadGuard !== undefined) uploadGuard.current = { busy: uploads.busy, cancelAll: uploads.cancelAll };
  const suggestion = useTimingSuggestion(editor, uploads.state);
  // A URL acompanha a aba aberta: o id dela (nada, na primeira). Variante ainda não salva não tem id, e a URL fica sem. O que a
  // URL pediu ao entrar e não valia (id que não existe, a primeira por extenso) também é corrigido aqui, uma vez.
  const shownVariantId = useStore(form.store, (state) => {
    const first = state.values.variants[0];
    const current = state.values.variants.find((variant) => variant.key === editor.currentKey) ?? first;
    return current === undefined || current === first ? undefined : current.id;
  });
  const writtenVariantId = useRef(requestedVariantId);
  useEffect(() => {
    if (shownVariantId === writtenVariantId.current) return;
    writtenVariantId.current = shownVariantId;
    onVariantChange?.(shownVariantId);
  }, [shownVariantId, onVariantChange]);
  // Apagar a variante da tela cancela o envio dela: o áudio não teria a que se ligar.
  const variantIds = useStore(form.store, (state) =>
    state.values.variants.flatMap((variant) => (variant.id === undefined ? [] : [variant.id])).join(','),
  );
  const { activeIds, cancel: cancelUpload } = uploads;
  useEffect(() => {
    const present = new Set(variantIds.split(','));
    for (const id of activeIds()) if (!present.has(id)) cancelUpload(id);
  }, [variantIds, activeIds, cancelUpload]);
  const audiosQuery = useQuery({
    ...textAudiosQueryOptions(editor.textId),
    enabled: meta.hasSaved,
    retry: retryQuery,
  });
  const audios = audiosQuery.data;
  const audiosFailed = audiosQuery.isError;
  // Variantes com áudio e frases sem tempo: "Concluir" continua ligado, mas deixa de ser a ação principal.
  const missingMarks = useStore(form.store, (state) =>
    state.values.variants.some(
      (variant) =>
        audios?.some((audio) => audio.variantId === variant.id) === true && missingCount(variant.sentences) > 0,
    ),
  );
  // Variantes cujos tempos o servidor descartou no último Salvar (o áudio foi trocado em outra aba).
  const discardedKeys = useStore(form.store, (state) =>
    state.values.variants
      .filter((variant) => variant.timingsDiscarded === true)
      .map((variant) => variant.key)
      .join(','),
  );
  // Avançar pelo histórico para o passo 2 ou 3 com texto ainda não dividido segue a regra da barra: fica no passo 1.
  const undivided = requested !== 1 && form.state.values.variants.some(needsDivision);
  const current: Step = requested !== 1 && (!meta.hasSaved || undivided) ? 1 : requested;
  // O passo que vale de verdade (não o pedido): o foco só troca de passo quando precisa.
  editor.stepRef.current = current;

  // O modo de marcar: a URL o pede, mas só abre se há áudio, frases e o que marcar, e sem envio de áudio no meio. Conferido
  // uma vez, ao chegar; depois a tela decide pelo que a pessoa faz nela.
  const wantsMarking = marking && current === 3;
  const [markingOpen, setMarkingOpen] = useState(false);
  useEffect(() => {
    if (!wantsMarking) {
      setMarkingOpen(false);
      return;
    }
    if (markingOpen) return;
    // Sem os áudios não dá para saber se há o que marcar: a consulta que falhou de vez decide como "não abre"; enquanto ela
    // tenta, o passo 3 comum fica à vista (abaixo), nunca uma tela vazia.
    if (audios === undefined) {
      if (audiosFailed) onMarkingChange?.(false, { replace: true });
      return;
    }
    const variants = form.state.values.variants;
    const variant = variants.find((item) => item.key === editor.currentKey) ?? variants[0];
    const id = variant?.id;
    const ok =
      variant !== undefined &&
      id !== undefined &&
      audios.some((audio) => audio.variantId === id) &&
      !isUploading(uploads.state[id]) &&
      missingCount(variant.sentences) > 0 &&
      variant.sentences.length > 0;
    if (ok) setMarkingOpen(true);
    else onMarkingChange?.(false, { replace: true });
  }, [wantsMarking, markingOpen, audios, audiosFailed, form, editor.currentKey, uploads.state, onMarkingChange]);
  const showMarking = wantsMarking && markingOpen;
  // Quem vai marcar não quer o chão mudando: entrar na tela de marcar cancela a sugestão.
  const { cancelAll: cancelSuggestions } = suggestion;
  useEffect(() => {
    if (showMarking) cancelSuggestions();
  }, [showMarking, cancelSuggestions]);
  // Aberta pela URL, a tela de marcar ainda está sendo decidida (um quadro, no efeito acima): o passo 3 comum não pisca antes.
  const hideStep = wantsMarking && audios !== undefined;
  const markingVariant = useStore(form.store, (state) =>
    showMarking ? (state.values.variants.find((item) => item.key === editor.currentKey) ?? null) : null,
  );
  const markingAudio = audios?.find((audio) => audio.variantId === markingVariant?.id);

  // Ao sair do modo o botão que abriu a tela volta a existir: o foco vai para ele.
  const wasMarking = useRef(false);
  useEffect(() => {
    if (wasMarking.current && !showMarking) {
      requestAnimationFrame(() =>
        (
          document.getElementById(MARK_ENTER_ID) ??
          document.getElementById('mark-restart') ??
          document.getElementById('wizard-step-3')
        )?.focus(),
      );
    }
    wasMarking.current = showMarking;
  }, [showMarking]);

  useEffect(() => {
    onDirtyChange?.(meta.dirty);
  }, [meta.dirty, onDirtyChange]);

  // Pedido de passo 2 ou 3 que não vale (histórico): volta ao 1 e mostra o porquê.
  // biome-ignore lint/correctness/useExhaustiveDependencies: só reage ao passo pedido
  useEffect(() => {
    if (requested !== 1 && current === 1) {
      changeStep(1, { replace: true });
      if (undivided) editor.checkDivided();
    }
  }, [requested]);

  // Trocar de passo tira da tela o botão que tinha o foco: o foco vai para o passo atual na barra.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const active = document.activeElement;
    if (active === null || active === document.body) document.getElementById(`wizard-step-${current}`)?.focus();
  }, [current]);

  // Enviar desliga o botão e o navegador joga o foco no body. Se o foco estava no botão ao clicar (ou no Enter), ele
  // volta quando o envio termina, com sucesso ou falha; quem moveu o foco no meio do envio não é puxado de volta.
  const restoreFocusTo = useRef<string | null>(null);
  const keepFocus = (event: { currentTarget: HTMLElement }) => {
    restoreFocusTo.current = document.activeElement === event.currentTarget ? event.currentTarget.id : null;
  };
  useEffect(() => {
    if (meta.saving || restoreFocusTo.current === null) return;
    const id = restoreFocusTo.current;
    restoreFocusTo.current = null;
    const active = document.activeElement;
    if (active === null || active === document.body) document.getElementById(id)?.focus();
  }, [meta.saving]);

  // Conta as escolhas de passo, para o "Próximo" não passar por cima do que veio depois: o clique num passo (o atual
  // também) e a troca do passo pedido, que é como o Voltar e o Avançar do navegador chegam aqui.
  const stepChoices = useRef(0);
  useLayoutEffect(() => {
    if (requested) stepChoices.current += 1;
  }, [requested]);
  function selectStep(next: Step) {
    stepChoices.current += 1;
    // O atual também segue adiante: com uma navegação pendente para outro passo, é ela que ele cancela.
    if (next !== 1 && (!meta.hasSaved || !editor.checkDivided())) return;
    changeStep(next);
  }

  async function goNext(target: 2 | 3) {
    // Sem mudanças só avança; com elas, salva e avança só se gravou.
    if (meta.hasSaved && !meta.dirty) {
      selectStep(target);
      return;
    }
    const chosen = stepChoices.current;
    await editor.save({ next: target, stillWanted: () => stepChoices.current === chosen });
  }

  // "Concluir" salva o que faltar e volta à lista; sem mudanças, só volta.
  async function finish() {
    if (meta.hasSaved && !meta.dirty) {
      onFinish?.();
      return;
    }
    await editor.save({ finish: true });
  }

  const banners = (
    <>
      {meta.deleted && (
        <div
          role="alert"
          className="grid gap-2 rounded-xl border border-destructive/45 bg-destructive/8 px-3.5 py-3 text-sm"
        >
          <b>Este texto foi apagado.</b>
          <span>O que você fez aqui continua na tela, mas não pode mais ser salvo. Copie o que quiser guardar.</span>
        </div>
      )}

      {discardedKeys !== '' &&
        discardedKeys.split(',').map((key) => <DiscardedNotice key={key} editor={editor} variantKey={key} />)}

      {meta.conflict !== null && (
        <div
          role="alert"
          className="grid gap-2 rounded-xl border border-destructive/45 bg-destructive/8 px-3.5 py-3 text-sm"
        >
          <b>Este texto foi salvo em outra aba.</b>
          <span>O que você fez aqui continua na tela, mas ainda não foi salvo.</span>
          <span>
            “Salvar a minha” substitui tudo o que foi salvo na outra aba, inclusive traduções, notas e marcações.
          </span>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="max-desk:min-h-11" onClick={() => void editor.loadSaved()}>
              Carregar a versão salva
            </Button>
            <Button variant="outline" size="sm" className="max-desk:min-h-11" onClick={editor.saveMine}>
              Salvar a minha
            </Button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[18px]">
      {showMarking && markingVariant?.id !== undefined && markingAudio !== undefined && (
        <MarkingScreen
          editor={editor}
          variantKey={markingVariant.key}
          variantId={markingVariant.id}
          audio={markingAudio}
          language={form.state.values.language}
          offsetMs={markOffsetMs}
          status={status}
          saveDisabled={meta.saving || meta.deleted}
          banners={banners}
          onSave={async (then) => (await editor.save(then === undefined ? {} : { then })) !== null}
          onExit={() => onMarkingChange?.(false)}
        />
      )}
      {/* Fora do passo escondido: o aviso também vale para o Salvar da tela de marcar. */}
      <CardsDialog
        count={meta.cardsAtRisk?.sentenceIds.length ?? null}
        onDismiss={editor.dismissCards}
        onConfirm={() => {
          // O botão Salvar fica desligado durante o envio: o foco volta a ele quando terminar.
          restoreFocusTo.current = 'text-save';
          editor.confirmCards();
        }}
      />
      <div hidden={hideStep} className={hideStep ? undefined : 'contents'}>
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {crumb}
            {current !== 1 ? <StepTitle editor={editor} /> : <EditorTitle isNew={isNew} />}
          </div>
          {meta.number !== null && (
            <span className="font-mono text-[11.5px] font-medium text-muted-foreground">
              #{String(meta.number).padStart(3, '0')}
            </span>
          )}
        </header>

        {banners}

        <WizardSteps editor={editor} step={current} saved={meta.hasSaved} audios={audios} onSelect={selectStep} />

        {/* O passo 1 fica montado (só escondido): os campos guardam o que foi digitado enquanto se está no passo 2. */}
        <div className={cn('grid grid-cols-[minmax(0,1fr)] content-start gap-[18px]', current !== 1 && 'hidden')}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 desk:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <form.Field name="title">
              {(field) => (
                <div>
                  <FieldLabel htmlFor="text-title">Título</FieldLabel>
                  <Input
                    id="text-title"
                    name="title"
                    autoComplete="off"
                    className={cn('max-desk:h-11', errors.title !== undefined && 'border-destructive')}
                    value={field.state.value}
                    aria-invalid={errors.title !== undefined}
                    aria-describedby={errors.title === undefined ? undefined : 'text-title-error'}
                    onChange={(event) => {
                      field.handleChange(event.target.value);
                      editor.markEdited('title');
                    }}
                  />
                  {errors.title !== undefined && <FieldError id="text-title-error">{errors.title}</FieldError>}
                </div>
              )}
            </form.Field>
            <form.Field name="sourceUrl">
              {(field) => (
                <div>
                  <FieldLabel htmlFor="text-source" hint="opcional">
                    Fonte
                  </FieldLabel>
                  <Input
                    id="text-source"
                    name="sourceUrl"
                    autoComplete="off"
                    className={cn('max-desk:h-11', errors.sourceUrl !== undefined && 'border-destructive')}
                    placeholder="https://…"
                    value={field.state.value}
                    aria-invalid={errors.sourceUrl !== undefined}
                    aria-describedby={errors.sourceUrl === undefined ? undefined : 'text-source-error'}
                    onChange={(event) => {
                      field.handleChange(event.target.value);
                      editor.markEdited('sourceUrl');
                    }}
                    onBlur={() => {
                      const normalized = normalizeSourceUrl(field.state.value);
                      if (typeof normalized === 'string' && normalized !== field.state.value) {
                        field.handleChange(normalized);
                        editor.markEdited('sourceUrl');
                      }
                    }}
                  />
                  {errors.sourceUrl !== undefined && <FieldError id="text-source-error">{errors.sourceUrl}</FieldError>}
                </div>
              )}
            </form.Field>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3.5 desk:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)]">
            <form.Subscribe
              selector={(state) =>
                [
                  state.values.language,
                  state.values.translationLanguage,
                  state.values.variants.some(
                    (variant) =>
                      variant.fullTranslation.trim() !== '' ||
                      variant.sentences.some((item) => item.translation.trim() !== ''),
                  ),
                ] as const
              }
            >
              {([language, translationLanguage, hasTranslations]) => (
                <>
                  <div>
                    <FieldLabel>Idioma do texto</FieldLabel>
                    <LanguageSelect
                      label="Idioma do texto"
                      value={language}
                      blocked={translationLanguage}
                      align="start"
                      triggerClassName="h-10 w-full max-desk:h-11 bg-card text-[15px] font-normal rounded-lg"
                      onChange={(next) => {
                        form.setFieldValue('language', next);
                        editor.markEdited('translationLanguage');
                      }}
                    />
                  </div>
                  <div>
                    <FieldLabel>Tradução para</FieldLabel>
                    <LanguageSelect
                      label="Tradução para"
                      value={translationLanguage}
                      blocked={language}
                      align="start"
                      triggerClassName="h-10 w-full max-desk:h-11 bg-card text-[15px] font-normal rounded-lg"
                      onChange={(next) => {
                        form.setFieldValue('translationLanguage', next);
                        editor.markEdited('translationLanguage');
                      }}
                    />
                    {errors.translationLanguage !== undefined && (
                      <FieldError id="text-language-error">{errors.translationLanguage}</FieldError>
                    )}
                    {hasTranslations && translationLanguage !== editor.savedTranslationLanguage && (
                      <p className="mt-2 text-[12.5px] text-muted-foreground">
                        As traduções já escritas continuam como estão.
                      </p>
                    )}
                  </div>
                </>
              )}
            </form.Subscribe>
            <TagsSection editor={editor} userTags={userTags} />
          </div>

          {current === 1 && <VariantsSection editor={editor} audios={audios ?? []} />}

          <form.Field name="notes">
            {(field) => (
              <div>
                <FieldLabel htmlFor="text-notes" hint="opcional · aceita Markdown">
                  Notas do texto
                </FieldLabel>
                <Textarea
                  id="text-notes"
                  name="notes"
                  autoComplete="off"
                  className="min-h-[110px] font-sans text-sm leading-[1.55]"
                  placeholder="Foco do texto, explicações, o que observar…"
                  value={field.state.value}
                  aria-invalid={errors.notes !== undefined}
                  aria-describedby={errors.notes === undefined ? undefined : 'text-notes-error'}
                  onChange={(event) => {
                    field.handleChange(event.target.value);
                    editor.markEdited('notes');
                  }}
                />
                {errors.notes !== undefined && <FieldError id="text-notes-error">{errors.notes}</FieldError>}
              </div>
            )}
          </form.Field>
        </div>

        {current === 2 && <TranslationStep editor={editor} onStep={selectStep} />}
        {current === 3 && (
          <AudioStep
            editor={editor}
            audios={audios ?? []}
            uploads={uploads}
            suggestion={suggestion}
            onStartMarking={() => onMarkingChange?.(true)}
            onGoToText={() => selectStep(1)}
          />
        )}

        {/* O rodapé e o mini-player do celular são uma pilha só: o mini-player fica acima do Salvar e, sem áudio, não deixa vão. */}
        <div className="sticky bottom-0 z-10 mt-auto -mx-4 desk:-mx-8">
          <MiniPlayer layout="bar" />
          <footer className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border bg-background px-4 py-3.5 desk:px-8">
            <span
              role="status"
              className={cn(
                'flex items-center gap-[7px] font-mono text-xs font-medium text-muted-foreground before:size-[7px] before:rounded-full',
                STATUS_DOT[status],
                status === 'failed' && 'text-destructive',
                'max-desk:w-full',
              )}
            >
              {STATUS_LABELS[status]}
            </span>
            <span className="flex gap-2 max-desk:w-full">
              <Button
                id="text-save"
                variant="outline"
                className={TOUCH}
                disabled={meta.saving || meta.deleted}
                onClick={(event) => {
                  keepFocus(event);
                  void editor.save();
                }}
              >
                Salvar
              </Button>
              {/* Um botão por passo: ao trocar de passo o anterior sai da tela e o foco vai para a barra. */}
              <Button
                key={current}
                id={`text-next-${current}`}
                variant={current === 3 && missingMarks ? 'outline' : 'default'}
                className={cn(TOUCH, 'max-desk:flex-1 aria-disabled:pointer-events-none aria-disabled:opacity-50')}
                // Durante o envio do áudio o botão fica desligado, mas com o foco: quem estava nele não o perde.
                focusableWhenDisabled={current === 3}
                disabled={meta.saving || meta.deleted || (current === 3 && uploads.busy)}
                onClick={(event) => {
                  keepFocus(event);
                  void (current === 3 ? finish() : goNext(current === 1 ? 2 : 3));
                }}
              >
                {current === 3 ? 'Concluir' : current === 1 ? 'Próximo: traduções' : 'Próximo: áudio'}
                {current !== 3 && <ChevronRight aria-hidden />}
              </Button>
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
}

// O servidor salvou o texto e descartou os tempos de uma variante: o áudio dela tinha sido trocado em outra aba.
function DiscardedNotice({ editor, variantKey }: { editor: ReturnType<typeof useTextEditor>; variantKey: string }) {
  const label = useStore(
    editor.form.store,
    (state) => state.values.variants.find((variant) => variant.key === variantKey)?.label ?? '',
  );
  const several = useStore(editor.form.store, (state) => state.values.variants.length > 1);
  return (
    <div
      role="alert"
      className="grid gap-2 rounded-xl border border-destructive/45 bg-destructive/8 px-3.5 py-3 text-sm"
    >
      <b>O áudio desta variante foi trocado em outra aba.{several ? ` (${label})` : ''}</b>
      <span>O texto foi salvo, mas as marcações eram do áudio antigo e foram descartadas.</span>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          className="max-desk:min-h-11"
          onClick={() => {
            editor.dismissTimingsNotice(variantKey);
            // O botão sai da tela: o foco vai para o passo atual na barra.
            requestAnimationFrame(() => document.getElementById(`wizard-step-${editor.stepRef.current}`)?.focus());
          }}
        >
          Entendi
        </Button>
      </div>
    </div>
  );
}

// O título do texto, nos passos 2 e 3 (o título é editado no passo 1).
function StepTitle({ editor }: { editor: ReturnType<typeof useTextEditor> }) {
  const title = useStore(editor.form.store, (state) => state.values.title);
  return <h1 className="t-display mt-1 [overflow-wrap:anywhere] max-desk:text-[28px]">{title}</h1>;
}
