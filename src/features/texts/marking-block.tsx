import { Flag, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { TextAudio } from '@/domain/audio';
import { currentGap, markedCount, restart } from '@/domain/marking';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { Button } from '@/shared/ui/button';
import { nextToCheck, undoSuggestion, type VariantState } from './editor-model';
import { TOUCH } from './form-parts';
import { MarkingList } from './marking-list';
import { RestartDialog } from './restart-dialog';
import { SUGGEST_ID, SuggestButton } from './suggest-button';
import { countSuggestion } from './suggestion-counts';
import { ReadyNotice, SuggestionNoticeBox } from './suggestion-notice';
import { useFineActions } from './use-fine-actions';
import type { useTextEditor } from './use-text-editor';
import type { TimingSuggestion } from './use-timing-suggestion';

type Editor = ReturnType<typeof useTextEditor>;

export const MARK_ENTER_ID = 'mark-enter';

// O bloco "Marcação" do passo 3: quantas frases têm tempo, o botão que abre a marcação e a lista com o ajuste fino.
const SPOKEN_DELAY_MS = 100;

// A região viva monta vazia e o texto entra depois, para ser ouvido. Cada resultado (`id`) é dito uma vez: `pending` vem
// vazio quando já foi, e o texto só sai da região quando o resultado muda.
function useSpoken(id: number | undefined, pending: string, onHeard: () => void): string {
  const [spoken, setSpoken] = useState<{ id: number | undefined; text: string }>();
  const heard = useStableCallback(onHeard);
  useEffect(() => {
    if (pending === '') return;
    const timer = setTimeout(() => {
      setSpoken({ id, text: pending });
      heard();
    }, SPOKEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [id, pending, heard]);
  // Trocar de resultado apaga o anterior: voltar a ele não o diz de novo.
  if (spoken !== undefined && spoken.id !== id) setSpoken(undefined);
  return spoken?.id === id ? (spoken?.text ?? '') : '';
}

export function MarkingBlock({
  editor,
  variant,
  audio,
  language,
  suggestion,
  uploading,
  onStart,
  onGoToText,
}: {
  editor: Editor;
  variant: VariantState;
  audio: TextAudio;
  language: string;
  suggestion: TimingSuggestion;
  // Há um áudio novo a caminho: marcar o áudio antigo não faz sentido.
  uploading: boolean;
  onStart: () => void;
  onGoToText: () => void;
}) {
  const { sentences } = variant;
  const total = sentences.length;
  const marked = markedCount(sentences);
  const full = total > 0 && marked === total;
  const gap = currentGap(sentences, audio.durationMs);
  const { openKey, open, actions } = useFineActions(editor, variant, audio.durationMs);
  const [confirming, setConfirming] = useState(false);
  // Variante sem id não tem áudio, então não chega aqui.
  const variantId = variant.id ?? '';
  const progress = suggestion.progress[variantId];
  const calculating = progress !== undefined;
  const notice = suggestion.notices[variantId];
  // Desfazer e conferir existem enquanto há frase sugerida, seja qual for o último cálculo. O aviso de um áudio que já
  // saiu da tela não vale; os de falha também não, quando já não há o que preencher.
  const counts = countSuggestion(sentences);
  const current =
    notice !== undefined && (notice.audioFileId === null || notice.audioFileId === audio.id) ? notice : undefined;
  const ready = current?.kind === 'ready' && counts.filled > 0 ? current : undefined;
  const suggested = counts.filled > 0;
  const problem =
    current !== undefined && current.kind !== 'ready' && (current.kind === 'discarded' || !full) ? current : undefined;
  const announcement =
    ready?.announcement ??
    (problem?.kind === 'too-few-pauses'
      ? 'Há poucas pausas neste áudio para sugerir os tempos. Nada foi preenchido.'
      : '');
  // Falha e descarte são anunciados pelo próprio quadro (`alert`); os outros, pela região de estado.
  const { markHeard } = suggestion;
  const spoken = useSpoken(current?.id, current === undefined || current.heard ? '' : announcement, () =>
    markHeard(variantId),
  );
  const alerting = problem !== undefined && problem.kind !== 'too-few-pauses' && !problem.heard;
  useEffect(() => {
    if (!alerting) return;
    const timer = setTimeout(() => markHeard(variantId), SPOKEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [alerting, markHeard, variantId]);
  // Com tudo preenchido "Sugerir tempos" sai da tela: o foco que estava nele vai para o aviso.
  const readyBox = useRef<HTMLDivElement>(null);
  const wantsFocus = ready?.focus === true;
  const { consumeFocus } = suggestion;
  useEffect(() => {
    if (!wantsFocus) return;
    if (full) readyBox.current?.focus();
    consumeFocus(variantId);
  }, [wantsFocus, full, consumeFocus, variantId]);
  const section = useRef<HTMLElement>(null);
  const suggest = () => void suggestion.start(variantId, audio);
  // O botão do aviso sai da tela junto com ele: o foco vai para "Sugerir tempos".
  const focusSuggest = () => requestAnimationFrame(() => document.getElementById(SUGGEST_ID)?.focus());

  // Abre o ajuste da próxima frase a conferir e põe o foco na linha dela.
  function goToNext() {
    const index = nextToCheck(
      sentences,
      sentences.findIndex((item) => item.key === openKey),
    );
    const item = sentences[index];
    if (item === undefined) return;
    open(item.key);
    section.current?.querySelector<HTMLElement>(`[data-row="${item.key}"] > button`)?.focus();
  }

  function undo() {
    editor.updateVariant(variant.key, (current) => ({ ...current, sentences: undoSuggestion(current.sentences) }));
    suggestion.dismiss(variantId);
    focusSuggest();
  }

  function restartAll() {
    setConfirming(false);
    editor.updateVariant(variant.key, (current) => ({ ...current, sentences: restart(current.sentences) }));
    // O botão "Recomeçar" sai da tela: o foco vai para o que toma o lugar dele.
    requestAnimationFrame(() => document.getElementById(MARK_ENTER_ID)?.focus());
  }

  function ruleText() {
    if (uploading) return 'Espere o envio terminar para marcar.';
    if (calculating) return 'Pode continuar usando a tela enquanto calcula.';
    if (marked > 0) return 'Abra uma frase marcada para ajustar os tempos. A marcação é salva pelo botão Salvar.';
    return '“Sugerir tempos” usa as pausas do áudio. Você confere antes de salvar.';
  }

  if (total === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 font-read text-[22px] leading-tight font-medium">Marcação</h2>
          <span className="text-[13px] text-muted-foreground">Divida o texto em frases no passo 1 para marcar.</span>
        </div>
        <Button variant="outline" className={TOUCH} onClick={onGoToText}>
          Ir para o passo 1
        </Button>
      </div>
    );
  }

  return (
    // Os controles do passo 3 têm alvo de 44 px também no computador.
    <section
      ref={section}
      aria-labelledby="mark-title"
      className="grid gap-3.5 [&_li_button]:min-h-11 [&_li_button[aria-label]]:min-w-11"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="mark-title" className="m-0 font-read text-[22px] leading-tight font-medium">
            Marcação
          </h2>
          <span className="mt-0.5 block font-mono text-xs font-medium text-muted-foreground">
            {marked}/{total} frases marcadas
          </span>
        </div>
        {full ? (
          <Button
            id="mark-restart"
            variant="outline"
            className="min-h-11 max-desk:w-full"
            disabled={uploading}
            onClick={() => setConfirming(true)}
          >
            <RotateCcw aria-hidden />
            Recomeçar
          </Button>
        ) : (
          <div className="flex flex-wrap gap-2 max-desk:grid max-desk:w-full">
            <Button
              id={MARK_ENTER_ID}
              variant={uploading ? 'outline' : 'default'}
              className="min-h-11 max-desk:w-full"
              disabled={uploading}
              onClick={onStart}
            >
              <Flag aria-hidden />
              {marked > 0 && gap !== null ? `Continuar da frase ${gap.first + 1}` : 'Marcar frases'}
            </Button>
            <SuggestButton progress={progress} disabled={uploading} onClick={suggest} />
          </div>
        )}
      </div>
      {/* Sempre montada: quem lê a tela ouve o fim do cálculo. */}
      <span role="status" className="sr-only">
        {spoken}
      </span>
      {suggested && (
        <ReadyNotice
          ref={readyBox}
          counts={counts}
          fresh={current?.kind === 'ready'}
          unsaved={editor.meta.dirty}
          onNext={goToNext}
          onUndo={undo}
        />
      )}
      {problem !== undefined && (
        <SuggestionNoticeBox
          key={problem.id}
          announce={!problem.heard}
          kind={problem.kind}
          uploading={uploading}
          onMark={onStart}
          onRetry={() => {
            suggest();
            focusSuggest();
          }}
          onDismiss={() => {
            suggestion.dismiss(variantId);
            focusSuggest();
          }}
        />
      )}
      {(calculating || uploading || marked > 0 || problem === undefined) && (
        <p className="-mt-2 text-[12.5px] text-muted-foreground">{ruleText()}</p>
      )}
      <MarkingList sentences={sentences} lang={language} currentIndex={-1} openKey={openKey} actions={actions} />
      <RestartDialog open={confirming} count={marked} onOpenChange={setConfirming} onConfirm={restartAll} />
    </section>
  );
}
