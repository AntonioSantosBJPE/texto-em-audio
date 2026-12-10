import { useStore } from '@tanstack/react-form';
import type { TextAudio } from '@/domain/audio';
import { formatDuration } from '@/shared/lib/format-duration';
import { cn } from '@/shared/lib/utils';
import type { VariantState } from './editor-model';
import type { useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;

// O que a aba da variante diz do áudio dela.
function tabCaption(variant: VariantState, audio: TextAudio | undefined): string {
  if (variant.id === undefined) return 'nova';
  return audio === undefined ? 'sem áudio' : formatDuration(audio.durationMs);
}

function VariantTabs({
  variants,
  audios,
  currentKey,
  onSelect,
}: {
  variants: VariantState[];
  audios: readonly TextAudio[];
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

// O passo 3: o áudio de cada variante.
export function AudioStep({ editor, audios }: { editor: Editor; audios: readonly TextAudio[] }) {
  const variants = useStore(editor.form.store, (state) => state.values.variants);
  const variant = variants.find((item) => item.key === editor.currentKey) ?? variants[0];
  if (variant === undefined) return null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-[18px]">
      {variants.length > 1 && (
        <VariantTabs
          variants={variants}
          audios={audios}
          currentKey={variant.key}
          onSelect={(key) => editor.setCurrentKey(key)}
        />
      )}
      <div>{variant.id === undefined && <NotSaved />}</div>
    </div>
  );
}
