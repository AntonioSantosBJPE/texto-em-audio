import { useStore } from '@tanstack/react-form';
import { Textarea } from '@/shared/ui/textarea';
import type { EditorErrors, VariantState } from './editor-model';
import { wordCount } from './editor-model';
import { FieldError, FieldLabel } from './form-parts';
import type { useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;

export function VariantsSection({ editor }: { editor: Editor }) {
  const variants = useStore(editor.form.store, (state) => state.values.variants);
  const variant = variants.find((item) => item.key === editor.currentKey) ?? variants[0];
  if (variant === undefined) return null;
  return <VariantBody editor={editor} variant={variant} errors={editor.errors.variants[variant.key]} />;
}

function VariantBody({
  editor,
  variant,
  errors,
}: {
  editor: Editor;
  variant: VariantState;
  errors: EditorErrors['variants'][string] | undefined;
}) {
  const textError = errors?.text;
  return (
    <div id="variant-region" tabIndex={-1} className="outline-none">
      <FieldLabel htmlFor="variant-text" hint={`${wordCount(variant.text)} palavras`}>
        Texto completo
      </FieldLabel>
      <Textarea
        id="variant-text"
        className="min-h-60"
        placeholder="Cole o texto aqui…"
        value={variant.text}
        aria-invalid={textError !== undefined}
        aria-describedby={textError === undefined ? undefined : 'variant-text-error'}
        onChange={(event) => {
          editor.updateVariant(variant.key, (current) => ({ ...current, text: event.target.value }));
          editor.clearVariantError(variant.key, 'text');
        }}
      />
      {textError !== undefined && <FieldError id="variant-text-error">{textError}</FieldError>}
      {errors?.sentences !== undefined && <FieldError id="variant-sentences-error">{errors.sentences}</FieldError>}
    </div>
  );
}
