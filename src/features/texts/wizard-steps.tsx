import { useStore } from '@tanstack/react-form';
import type { ReactNode } from 'react';
import type { TextAudio } from '@/domain/audio';
import { markedCount, type Timed } from '@/domain/marking';
import { cn } from '@/shared/lib/utils';
import { countTranslated, type Step } from './editor-model';
import type { useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;

function StepButton({
  id,
  number,
  current,
  disabled,
  title,
  caption,
  onClick,
}: {
  id: string;
  number: Step;
  current: boolean;
  disabled?: boolean;
  title: string;
  caption: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      id={id}
      type="button"
      disabled={disabled}
      aria-current={current ? 'step' : undefined}
      className={cn(
        'flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-[5px] rounded-xl border border-border bg-card p-2 text-left max-desk:min-h-11 desk:flex-row desk:items-center desk:gap-2.5 desk:px-3 desk:py-2.5 disabled:cursor-default disabled:opacity-65',
        current && 'border-foreground',
      )}
      onClick={onClick}
    >
      <span
        aria-hidden
        className={cn(
          'grid size-[22px] flex-none place-items-center rounded-full border-[1.5px] border-border font-mono text-[11px] font-semibold text-muted-foreground desk:size-[26px] desk:text-xs',
          current && 'border-foreground bg-foreground text-background',
        )}
      >
        {number}
      </span>
      <span className="min-w-0">
        <b className="block min-h-[2.4em] text-[12.5px] leading-[1.2] font-semibold desk:min-h-0 desk:text-sm desk:leading-normal">
          {title}
        </b>
        <small className="font-mono text-[10px] font-medium whitespace-nowrap text-muted-foreground desk:text-[11px]">
          {caption}
        </small>
      </span>
    </button>
  );
}

// Legenda do passo do áudio: quantas variantes já têm áudio (as ainda não salvas contam no total) e, com todas enviadas,
// quantas frases estão marcadas.
export function audioCaption(
  variants: readonly { id?: string | undefined; sentences: readonly Timed[] }[],
  audios: readonly TextAudio[],
): ReactNode {
  const sent = variants.filter(
    (variant) => variant.id !== undefined && audios.some((audio) => audio.variantId === variant.id),
  ).length;
  const total = variants.reduce((sum, variant) => sum + variant.sentences.length, 0);
  if (sent === variants.length && total > 0) {
    const marked = variants.reduce((sum, variant) => sum + markedCount(variant.sentences), 0);
    return (
      <>
        {marked}/{total}
        <span className="max-desk:hidden"> marcadas</span>
      </>
    );
  }
  if (variants.length > 1) return `${sent}/${variants.length} enviados`;
  return sent > 0 ? 'enviado' : 'sem áudio';
}

// A barra de passos do cadastro. Os números vêm do documento aberto, somando todas as variantes.
export function WizardSteps({
  editor,
  step,
  saved,
  audios,
  onSelect,
}: {
  editor: Editor;
  step: Step;
  saved: boolean;
  // Os áudios já enviados; `undefined` enquanto a consulta não respondeu.
  audios: readonly TextAudio[] | undefined;
  onSelect: (step: Step) => void;
}) {
  const total = useStore(editor.form.store, (state) =>
    state.values.variants.reduce((sum, variant) => sum + variant.sentences.length, 0),
  );
  const done = useStore(editor.form.store, (state) =>
    state.values.variants.reduce((sum, variant) => sum + countTranslated(variant.sentences), 0),
  );
  const variants = useStore(editor.form.store, (state) => state.values.variants);
  const audioText = audioCaption(variants, audios ?? []);
  return (
    <fieldset className="m-0 flex min-w-0 gap-1.5 border-0 p-0 desk:gap-2">
      <legend className="sr-only">Passos do cadastro</legend>
      <StepButton
        id="wizard-step-1"
        number={1}
        current={step === 1}
        title="Texto e frases"
        caption={`${total} ${total === 1 ? 'frase' : 'frases'}`}
        onClick={() => onSelect(1)}
      />
      <StepButton
        id="wizard-step-2"
        number={2}
        current={step === 2}
        disabled={!saved}
        title="Traduções e notas"
        caption={
          saved ? (
            <>
              {done}/{total}
              <span className="max-desk:hidden"> traduzidas</span>
            </>
          ) : (
            'salve antes'
          )
        }
        onClick={() => onSelect(2)}
      />
      <StepButton
        id="wizard-step-3"
        number={3}
        current={step === 3}
        disabled={!saved}
        title="Áudio e marcação"
        caption={saved ? audioText : 'salve antes'}
        onClick={() => onSelect(3)}
      />
    </fieldset>
  );
}
