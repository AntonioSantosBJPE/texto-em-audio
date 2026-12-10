import { useStore } from '@tanstack/react-form';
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
  caption: string;
  onClick: () => void;
}) {
  return (
    <button
      id={id}
      type="button"
      disabled={disabled}
      aria-current={current ? 'step' : undefined}
      className={cn(
        'flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-2 py-2 text-left max-desk:min-h-11 desk:gap-2.5 desk:px-3 desk:py-2.5 disabled:cursor-default disabled:opacity-65',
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
        <b className="block text-[12.5px] font-semibold desk:text-sm">{title}</b>
        <small className="font-mono text-[10.5px] font-medium text-muted-foreground desk:text-[11px]">{caption}</small>
      </span>
    </button>
  );
}

// A barra de passos do cadastro. Os números vêm do documento aberto, somando todas as variantes.
export function WizardSteps({
  editor,
  step,
  saved,
  onSelect,
}: {
  editor: Editor;
  step: Step;
  saved: boolean;
  onSelect: (step: Step) => void;
}) {
  const total = useStore(editor.form.store, (state) =>
    state.values.variants.reduce((sum, variant) => sum + variant.sentences.length, 0),
  );
  const done = useStore(editor.form.store, (state) =>
    state.values.variants.reduce((sum, variant) => sum + countTranslated(variant.sentences), 0),
  );
  return (
    <fieldset className="m-0 flex min-w-0 gap-2 border-0 p-0">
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
        caption={saved ? `${done}/${total} traduzidas` : 'salve antes'}
        onClick={() => onSelect(2)}
      />
    </fieldset>
  );
}
