import { Flag, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { TextAudio } from '@/domain/audio';
import { currentGap, markedCount, restart } from '@/domain/marking';
import { Button } from '@/shared/ui/button';
import type { VariantState } from './editor-model';
import { TOUCH } from './form-parts';
import { MarkingList } from './marking-list';
import { RestartDialog } from './restart-dialog';
import { SUGGEST_ID, SuggestButton } from './suggest-button';
import { SuggestionNoticeBox } from './suggestion-notice';
import { useFineActions } from './use-fine-actions';
import type { useTextEditor } from './use-text-editor';
import type { TimingSuggestion } from './use-timing-suggestion';

type Editor = ReturnType<typeof useTextEditor>;

export const MARK_ENTER_ID = 'mark-enter';

// O bloco "Marcação" do passo 3: quantas frases têm tempo, o botão que abre a marcação e a lista com o ajuste fino.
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
  const { openKey, actions } = useFineActions(editor, variant, audio.durationMs);
  const [confirming, setConfirming] = useState(false);
  const progress = suggestion.progress[variant.key];
  const calculating = progress !== undefined;
  const notice = suggestion.notices[variant.key];
  // O aviso de um áudio que já saiu da tela não vale; os de falha também não, quando já não há o que preencher.
  const shown =
    notice !== undefined &&
    (notice.audioFileId === null || notice.audioFileId === audio.id) &&
    (notice.kind === 'discarded' || !full)
      ? notice
      : undefined;
  const suggest = () => void suggestion.start(variant.key, audio);
  // O botão do aviso sai da tela junto com ele: o foco vai para "Sugerir tempos".
  const focusSuggest = () => requestAnimationFrame(() => document.getElementById(SUGGEST_ID)?.focus());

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
    <section aria-labelledby="mark-title" className="grid gap-3.5">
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
        {shown?.kind === 'too-few-pauses'
          ? 'Há poucas pausas neste áudio para sugerir os tempos. Nada foi preenchido.'
          : ''}
      </span>
      {shown !== undefined && (
        <SuggestionNoticeBox
          kind={shown.kind}
          uploading={uploading}
          onMark={onStart}
          onRetry={() => {
            suggest();
            focusSuggest();
          }}
          onDismiss={() => {
            suggestion.dismiss(variant.key);
            focusSuggest();
          }}
        />
      )}
      {(calculating || uploading || marked > 0 || shown === undefined) && (
        <p className="-mt-2 text-[12.5px] text-muted-foreground">{ruleText()}</p>
      )}
      <MarkingList sentences={sentences} lang={language} currentIndex={-1} openKey={openKey} actions={actions} />
      <RestartDialog open={confirming} count={marked} onOpenChange={setConfirming} onConfirm={restartAll} />
    </section>
  );
}
