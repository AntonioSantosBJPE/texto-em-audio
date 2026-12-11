import { Flag, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { VariantAudio } from '@/domain/audio';
import { currentGap, markedCount, restart } from '@/domain/marking';
import { useIsPhone } from '@/shared/lib/use-phone';
import { Button } from '@/shared/ui/button';
import type { VariantState } from './editor-model';
import { TOUCH } from './form-parts';
import { MarkingList } from './marking-list';
import { RestartDialog } from './restart-dialog';
import { useFineActions } from './use-fine-actions';
import type { useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;

export const MARK_ENTER_ID = 'mark-enter';

// O bloco "Marcação" do passo 3: quantas frases têm tempo, o botão que abre a marcação e a lista com o ajuste fino.
export function MarkingBlock({
  editor,
  variant,
  audio,
  language,
  uploading,
  onStart,
  onGoToText,
}: {
  editor: Editor;
  variant: VariantState;
  audio: VariantAudio;
  language: string;
  // Há um áudio novo a caminho: marcar o áudio antigo não faz sentido.
  uploading: boolean;
  onStart: () => void;
  onGoToText: () => void;
}) {
  const phone = useIsPhone();
  const { sentences } = variant;
  const total = sentences.length;
  const marked = markedCount(sentences);
  const full = total > 0 && marked === total;
  const gap = currentGap(sentences, audio.durationMs);
  const { openKey, actions } = useFineActions(editor, variant, audio.durationMs);
  const [confirming, setConfirming] = useState(false);

  function restartAll() {
    setConfirming(false);
    editor.updateVariant(variant.key, (current) => ({ ...current, sentences: restart(current.sentences) }));
    // O botão "Recomeçar" sai da tela: o foco vai para o que toma o lugar dele.
    requestAnimationFrame(() => document.getElementById(MARK_ENTER_ID)?.focus());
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
            className={`${TOUCH} max-desk:w-full`}
            disabled={uploading}
            onClick={() => setConfirming(true)}
          >
            <RotateCcw aria-hidden />
            Recomeçar
          </Button>
        ) : (
          <Button
            id={MARK_ENTER_ID}
            variant={uploading ? 'outline' : 'default'}
            className={`${TOUCH} max-desk:w-full`}
            disabled={uploading}
            onClick={onStart}
          >
            <Flag aria-hidden />
            {marked > 0 && gap !== null ? `Continuar da frase ${gap.first + 1}` : 'Marcar frases'}
          </Button>
        )}
      </div>
      <p className="-mt-2 text-[12.5px] text-muted-foreground">
        {uploading
          ? 'Espere o envio terminar para marcar.'
          : marked > 0
            ? 'Abra uma frase marcada para ajustar os tempos. A marcação é salva pelo botão Salvar.'
            : `O áudio toca e você marca o fim de cada frase ${phone ? 'com um toque.' : 'com a barra de espaço.'}`}
      </p>
      <MarkingList sentences={sentences} lang={language} currentIndex={-1} openKey={openKey} actions={actions} />
      <RestartDialog open={confirming} count={marked} onOpenChange={setConfirming} onConfirm={restartAll} />
    </section>
  );
}
