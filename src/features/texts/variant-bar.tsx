import { useStore } from '@tanstack/react-form';
import { Edit3, Plus, X } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import type { TextAudio } from '@/domain/audio';
import { VARIANT_LABEL_MAX, VARIANTS_MAX } from '@/domain/texts';
import { cn } from '@/shared/lib/utils';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { addVariant, labelProblem, removeVariant, type VariantState } from './editor-model';
import { FieldError, FieldLabel, TOUCH } from './form-parts';
import type { useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;
type Dialogs = 'new' | 'rename' | 'delete' | null;

// Pede o nome de uma variante e mostra o problema do nome, se houver.
function NameField({
  id,
  label,
  value,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        className="max-desk:h-11"
        maxLength={VARIANT_LABEL_MAX}
        value={value}
        aria-invalid={error !== undefined}
        aria-describedby={error === undefined ? undefined : `${id}-error`}
        onChange={(event) => onChange(event.target.value)}
      />
      {error !== undefined && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}

function NewVariantForm({
  variants,
  current,
  onCreate,
}: {
  variants: VariantState[];
  current: VariantState;
  onCreate: (input: { currentLabel?: string; label: string; copy: boolean }) => void;
}) {
  // Só a primeira variante precisa ganhar nome agora: antes ela podia ficar sem.
  const nameCurrent = variants.length === 1;
  const [currentLabel, setCurrentLabel] = useState(current.label);
  const [label, setLabel] = useState('');
  const [copy, setCopy] = useState(true);
  const [tried, setTried] = useState(false);
  const others = variants.filter((variant) => variant.key !== current.key).map((variant) => variant.label);
  const currentError = nameCurrent && tried ? labelProblem(currentLabel, others) : undefined;
  const newError = tried
    ? labelProblem(label, [...(nameCurrent ? [currentLabel] : variants.map((variant) => variant.label)), ...others])
    : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    const taken = [...others, ...(nameCurrent ? [currentLabel] : [])];
    const bad =
      (nameCurrent && labelProblem(currentLabel, others) !== undefined) ||
      labelProblem(label, taken.length > 0 ? taken : []) !== undefined;
    if (bad) return;
    onCreate({ ...(nameCurrent ? { currentLabel: currentLabel.trim() } : {}), label: label.trim(), copy });
  }

  return (
    <form className="grid gap-3.5" onSubmit={submit} noValidate>
      <DialogTitle>Nova variante</DialogTitle>
      <DialogDescription>Cada variante tem seu texto, frases e áudio.</DialogDescription>
      {nameCurrent && (
        <NameField
          id="variant-current-name"
          label="Nome da variante atual"
          value={currentLabel}
          error={currentError}
          onChange={setCurrentLabel}
        />
      )}
      <NameField
        id="variant-new-name"
        label="Nome da nova variante"
        value={label}
        error={newError}
        onChange={setLabel}
      />
      <div className="flex items-center gap-2 text-sm max-desk:min-h-11">
        <Checkbox id="variant-copy" checked={copy} onCheckedChange={(next) => setCopy(next === true)} />
        <label htmlFor="variant-copy">Começar com uma cópia das frases e traduções</label>
      </div>
      <p className="-mt-1 text-[12.5px] text-muted-foreground">O áudio e a marcação não são copiados.</p>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" className={TOUCH} type="button" />}>Cancelar</DialogClose>
        <Button type="submit" className={TOUCH}>
          Criar variante
        </Button>
      </DialogFooter>
    </form>
  );
}

function RenameForm({
  variants,
  current,
  onRename,
}: {
  variants: VariantState[];
  current: VariantState;
  onRename: (label: string) => void;
}) {
  const [label, setLabel] = useState(current.label);
  const [tried, setTried] = useState(false);
  const others = variants.filter((variant) => variant.key !== current.key).map((variant) => variant.label);
  const error = tried ? labelProblem(label, others) : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (labelProblem(label, others) !== undefined) return;
    onRename(label.trim());
  }

  return (
    <form className="grid gap-3.5" onSubmit={submit} noValidate>
      <DialogTitle>Renomear variante</DialogTitle>
      <DialogDescription>O nome aparece nas abas das variantes.</DialogDescription>
      <NameField id="variant-rename" label="Nome da variante" value={label} error={error} onChange={setLabel} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" className={TOUCH} type="button" />}>Cancelar</DialogClose>
        <Button type="submit" className={TOUCH}>
          Renomear
        </Button>
      </DialogFooter>
    </form>
  );
}

export function VariantBar({ editor, audios }: { editor: Editor; audios: readonly TextAudio[] }) {
  const { form, errors, currentKey } = editor;
  const variants = useStore(form.store, (state) => state.values.variants);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  // Para onde o foco volta ao fechar um diálogo: por padrão ao botão que o abriu, mas criar e apagar mudam a aba.
  const returnTo = useRef<string | null>(null);
  const current = variants.find((variant) => variant.key === currentKey) ?? variants[0];
  if (current === undefined) return null;
  const hasAudio = audios.some((audio) => audio.variantId === current.id);
  const multi = variants.length > 1;
  const finalFocus = () => (returnTo.current === null ? true : (document.getElementById(returnTo.current) ?? true));
  const close = () => setDialog(null);

  function create(input: { currentLabel?: string; label: string; copy: boolean }) {
    // A cópia leva o que está na tela: a frase em edição entra antes (D6).
    if (input.copy) editor.applySentenceDraft();
    const result = addVariant(form.state.values.variants, current?.key ?? '', input);
    form.setFieldValue('variants', result.variants);
    editor.markEdited();
    editor.setCurrentKey(result.newKey);
    returnTo.current = `variant-tab-${result.newKey}`;
    close();
  }

  function rename(label: string) {
    editor.updateVariant(current?.key ?? '', (variant) => ({ ...variant, label }));
    editor.clearVariantError(current?.key ?? '', 'label');
    returnTo.current = `variant-tab-${current?.key}`;
    close();
  }

  function remove() {
    const result = removeVariant(variants, current?.key ?? '');
    form.setFieldValue('variants', result.variants);
    editor.markEdited();
    if (result.focusKey !== undefined) editor.setCurrentKey(result.focusKey);
    returnTo.current = result.variants.length > 1 ? `variant-tab-${result.focusKey}` : 'variant-new';
    close();
  }

  const labelErrors = variants.flatMap((variant) => {
    const message = errors.variants[variant.key]?.label;
    return message === undefined ? [] : [{ key: variant.key, message }];
  });

  return (
    <div>
      <FieldLabel hint="opcional">Variante</FieldLabel>
      <div className="flex flex-wrap items-center gap-2">
        {multi && (
          <fieldset className="m-0 inline-flex max-w-full min-w-0 overflow-auto rounded-[10px] border-0 bg-muted p-[3px]">
            <legend className="sr-only">Variantes</legend>
            {variants.map((variant) => (
              <button
                key={variant.key}
                id={`variant-tab-${variant.key}`}
                type="button"
                aria-pressed={variant.key === current.key}
                className={cn(
                  'cursor-pointer rounded-[7px] px-3.5 py-2 text-[12.5px] font-semibold whitespace-nowrap text-muted-foreground max-desk:min-h-11',
                  variant.key === current.key && 'bg-card text-foreground shadow-card',
                )}
                onClick={() => editor.setCurrentKey(variant.key)}
              >
                {variant.label}
              </button>
            ))}
          </fieldset>
        )}
        {variants.length < VARIANTS_MAX && (
          <Button
            id="variant-new"
            variant="ghost"
            size="sm"
            className="max-desk:min-h-11"
            onClick={() => {
              returnTo.current = null;
              setDialog('new');
            }}
          >
            <Plus aria-hidden />
            Nova variante
          </Button>
        )}
        {multi && (
          <>
            <Button
              id="variant-rename-open"
              variant="ghost"
              size="sm"
              className="max-desk:min-h-11"
              onClick={() => {
                returnTo.current = 'variant-rename-open';
                setDialog('rename');
              }}
            >
              <Edit3 aria-hidden />
              Renomear
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="max-desk:min-h-11"
              onClick={() => {
                returnTo.current = null;
                setDialog('delete');
              }}
            >
              <X aria-hidden />
              Apagar
            </Button>
          </>
        )}
      </div>
      {labelErrors.map(({ key, message }) => (
        <FieldError key={key} id={`variant-label-error-${key}`}>
          {message}
        </FieldError>
      ))}

      <Dialog open={dialog === 'new'} onOpenChange={(open) => !open && close()}>
        <DialogContent finalFocus={finalFocus}>
          <NewVariantForm variants={variants} current={current} onCreate={create} />
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === 'rename'} onOpenChange={(open) => !open && close()}>
        <DialogContent finalFocus={finalFocus}>
          <RenameForm variants={variants} current={current} onRename={rename} />
        </DialogContent>
      </Dialog>
      <AlertDialog open={dialog === 'delete'} onOpenChange={(open) => !open && close()}>
        <AlertDialogContent finalFocus={finalFocus} initialFocus={cancelDelete}>
          <AlertDialogTitle className="[overflow-wrap:anywhere]">Apagar “{current.label}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {current.sentences.length === 1
              ? `A frase desta variante, com a tradução${hasAudio ? ',' : ' e'} a nota${hasAudio ? ' e o áudio' : ''}, sai do texto quando você salvar.`
              : `As ${current.sentences.length} frases desta variante, com as traduções${hasAudio ? ',' : ' e'} as notas${hasAudio ? ' e o áudio' : ''}, saem do texto quando você salvar.`}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel ref={cancelDelete} className={TOUCH}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className={cn(TOUCH, 'bg-destructive text-card hover:bg-destructive/90')}
              onClick={remove}
            >
              Apagar variante
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
