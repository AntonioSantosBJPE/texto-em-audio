import { useStore } from '@tanstack/react-form';
import { useEffect } from 'react';
import type { TextAudio } from '@/domain/audio';
import { markedCount } from '@/domain/marking';
import { formatDuration } from '@/shared/lib/format-duration';
import { cn } from '@/shared/lib/utils';
import { AudioPanel } from './audio-panel';
import type { VariantState } from './editor-model';
import { MarkingBlock } from './marking-block';
import type { AudioUploads } from './use-audio-uploads';
import type { useTextEditor } from './use-text-editor';
import type { TimingSuggestion } from './use-timing-suggestion';

type Editor = ReturnType<typeof useTextEditor>;

// O que a aba da variante diz do áudio dela: as frases marcadas quando há áudio e frases, senão a duração.
function tabCaption(variant: VariantState, audio: TextAudio | undefined, uploading: boolean): string {
  if (variant.id === undefined) return 'nova';
  if (uploading) return 'enviando';
  if (audio === undefined) return 'sem áudio';
  return variant.sentences.length > 0
    ? `${markedCount(variant.sentences)}/${variant.sentences.length}`
    : formatDuration(audio.durationMs);
}

// Envio em andamento (a falha não conta: ela tem o cartão dela).
export const isUploading = (entry: AudioUploads['state'][string] | undefined) =>
  entry?.upload !== undefined && entry.upload.phase !== 'failed';

function VariantTabs({
  variants,
  audios,
  uploads,
  currentKey,
  onSelect,
}: {
  variants: VariantState[];
  audios: readonly TextAudio[];
  uploads: AudioUploads['state'];
  currentKey: string;
  onSelect: (key: string) => void;
}) {
  return (
    <fieldset className="m-0 inline-flex max-w-full min-w-0 justify-self-start overflow-auto rounded-[10px] border-0 bg-muted p-[3px]">
      <legend className="sr-only">Variante</legend>
      {variants.map((variant) => (
        <button
          key={variant.key}
          id={`audio-tab-${variant.key}`}
          type="button"
          aria-pressed={variant.key === currentKey}
          className={cn(
            'cursor-pointer rounded-[7px] px-[7px] py-2 text-xs font-semibold whitespace-nowrap text-muted-foreground max-desk:min-h-11 desk:px-3.5 desk:text-[12.5px]',
            variant.key === currentKey && 'bg-card text-foreground shadow-card',
          )}
          onClick={() => onSelect(variant.key)}
        >
          {variant.label}{' '}
          <span className="ml-0.5 font-mono text-[10.5px] font-medium desk:ml-1 desk:text-[11.5px]">
            {tabCaption(
              variant,
              audios.find((audio) => audio.variantId === variant.id),
              variant.id !== undefined && isUploading(uploads[variant.id]),
            )}
          </span>
        </button>
      ))}
    </fieldset>
  );
}

// Variante criada nesta tela e ainda sem ID no servidor: o áudio só se liga a uma variante gravada.
function NotSaved() {
  return (
    <div className="grid justify-items-center gap-2.5 rounded-[14px] border border-dashed border-border px-5 py-9 text-center">
      <b className="font-read text-xl leading-tight font-medium">Esta variante ainda não foi salva</b>
      <span className="text-[13px] text-muted-foreground">Salve o texto para enviar o áudio dela.</span>
    </div>
  );
}

// Soltar um arquivo fora da área não pode abrir o áudio no navegador e tirar a pessoa da tela.
function useBlockStrayDrops() {
  useEffect(() => {
    const block = (event: DragEvent) => {
      if (event.dataTransfer !== null && Array.from(event.dataTransfer.types).includes('Files')) event.preventDefault();
    };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);
}

// O passo 3: o áudio de cada variante.
export function AudioStep({
  editor,
  audios,
  uploads,
  suggestion,
  onStartMarking,
  onGoToText,
}: {
  editor: Editor;
  audios: readonly TextAudio[];
  uploads: AudioUploads;
  suggestion: TimingSuggestion;
  onStartMarking: () => void;
  onGoToText: () => void;
}) {
  useBlockStrayDrops();
  const variants = useStore(editor.form.store, (state) => state.values.variants);
  const language = useStore(editor.form.store, (state) => state.values.language);
  const variant = variants.find((item) => item.key === editor.currentKey) ?? variants[0];
  if (variant === undefined) return null;
  const audio = audios.find((item) => item.variantId === variant.id);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-[18px]">
      {variants.length > 1 && (
        <VariantTabs
          variants={variants}
          audios={audios}
          uploads={uploads.state}
          currentKey={variant.key}
          onSelect={(key) => editor.setCurrentKey(key)}
        />
      )}
      {variant.id === undefined ? (
        <NotSaved />
      ) : (
        <>
          <AudioPanel
            key={variant.id}
            variantId={variant.id}
            audio={audio}
            entry={uploads.state[variant.id]}
            multi={variants.length > 1}
            markedCount={markedCount(variant.sentences)}
            onPick={(file) => variant.id !== undefined && uploads.start(variant.id, file)}
            onCancel={() => variant.id !== undefined && uploads.cancel(variant.id)}
            onRetry={() => variant.id !== undefined && uploads.retry(variant.id)}
          />
          {audio !== undefined && (
            <MarkingBlock
              editor={editor}
              variant={variant}
              audio={audio}
              language={language}
              suggestion={suggestion}
              uploading={isUploading(uploads.state[variant.id])}
              onStart={onStartMarking}
              onGoToText={onGoToText}
            />
          )}
        </>
      )}
    </div>
  );
}
