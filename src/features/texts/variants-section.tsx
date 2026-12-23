import { useStore } from '@tanstack/react-form';
import { Edit3, Scissors } from 'lucide-react';
import { useState } from 'react';
import type { TextAudio } from '@/domain/audio';
import { joinSentences } from '@/domain/sentences';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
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
import { Textarea } from '@/shared/ui/textarea';
import {
  divideVariant,
  type EditorErrors,
  lostByDividing,
  type SentenceItem,
  type VariantState,
  wordCount,
} from './editor-model';
import { FieldError, FieldLabel, TOUCH } from './form-parts';
import { SentenceList } from './sentence-list';
import type { useTextEditor } from './use-text-editor';
import { VariantBar } from './variant-bar';

type Editor = ReturnType<typeof useTextEditor>;

export function VariantsSection({ editor, audios }: { editor: Editor; audios: readonly TextAudio[] }) {
  const variants = useStore(editor.form.store, (state) => state.values.variants);
  const variant = variants.find((item) => item.key === editor.currentKey) ?? variants[0];
  if (variant === undefined) return null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
      <VariantBar editor={editor} audios={audios} />
      <VariantBody key={variant.key} editor={editor} variant={variant} errors={editor.errors.variants[variant.key]} />
    </div>
  );
}

function focusLater(id: string) {
  // Depois do próximo desenho: o controle ainda não existe.
  requestAnimationFrame(() => document.getElementById(id)?.focus());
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
  const { key } = variant;
  const textError = errors?.text;
  const hasSentences = variant.sentences.length > 0;
  const setSentences = useStableCallback((sentences: SentenceItem[]) =>
    editor.updateVariant(key, (current) => ({ ...current, sentences })),
  );

  const draftKey = useStore(editor.form.store, (state) =>
    state.values.sentenceDraft?.variantKey === key ? state.values.sentenceDraft.sentenceKey : null,
  );
  const draftText = useStableCallback(() => editor.form.state.values.sentenceDraft?.text);
  const startEdit = useStableCallback((sentenceKey: string, text: string) =>
    editor.startSentenceEdit(key, sentenceKey, text),
  );
  const typeDraft = useStableCallback(editor.typeSentenceDraft);
  const applyDraft = useStableCallback(editor.applySentenceDraft);
  const discardDraft = useStableCallback(editor.discardSentenceDraft);

  const [confirming, setConfirming] = useState(false);
  const { count: lost, marked: lostMarks } = lostByDividing(variant.sentences);

  // Refazer as frases perde as traduções e notas: só pergunta quando há o que perder.
  function requestDivide() {
    if (hasSentences && lost > 0) setConfirming(true);
    else divide();
  }

  function divide() {
    editor.updateVariant(key, divideVariant);
    editor.clearVariantError(key, 'text');
    editor.clearVariantError(key, 'sentences');
    // O foco vai para a primeira frase (ou para o botão que reabre o texto, se não sobrou nenhuma).
    requestAnimationFrame(() => {
      const first = document.querySelector<HTMLElement>('[data-line]');
      (first ?? document.getElementById('edit-full-text'))?.focus();
    });
  }

  // Abrir e fechar a edição do texto completo não muda o conteúdo: não conta como mudança.
  function openFullText() {
    editor.applySentenceDraft();
    editor.updateVariant(key, (current) => ({ ...current, mode: 'text', text: joinSentences(current.sentences) }), {
      silent: true,
    });
    focusLater('variant-text');
  }

  function cancelFullText() {
    editor.updateVariant(key, (current) => ({ ...current, mode: 'list', text: '' }), { silent: true });
    focusLater('edit-full-text');
  }

  return (
    <div id="variant-region" tabIndex={-1} className="outline-none">
      {variant.mode === 'text' ? (
        <div>
          <FieldLabel htmlFor="variant-text" hint={`${wordCount(variant.text)} palavras`}>
            Texto completo
          </FieldLabel>
          <Textarea
            id="variant-text"
            name="variantText"
            autoComplete="off"
            className="min-h-60"
            placeholder="Cole o texto aqui…"
            value={variant.text}
            aria-invalid={textError !== undefined}
            aria-describedby={textError === undefined ? undefined : 'variant-text-error'}
            onChange={(event) => {
              editor.updateVariant(key, (current) => ({ ...current, text: event.target.value }));
              editor.clearVariantError(key, 'text');
            }}
          />
          {textError !== undefined && <FieldError id="variant-text-error">{textError}</FieldError>}
          {hasSentences ? (
            <p className="mt-1.5 text-[13px] text-[color-mix(in_oklab,var(--phase-praticar)_70%,var(--foreground))]">
              Dividir de novo refaz as frases a partir deste texto. Os ajustes feitos à mão se perdem.
            </p>
          ) : (
            <p className="mt-2 text-[12.5px] text-muted-foreground">
              A divisão corta no ponto final, na exclamação, na interrogação e na quebra de linha. Depois você ajusta à
              mão.
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button
              variant="outline"
              className={TOUCH}
              disabled={variant.text.trim() === '' && !hasSentences}
              onClick={requestDivide}
            >
              <Scissors aria-hidden />
              {hasSentences ? 'Dividir de novo' : 'Dividir em frases'}
            </Button>
            {hasSentences && (
              <Button variant="ghost" className={TOUCH} onClick={cancelFullText}>
                Cancelar
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <b className="text-[13px] font-semibold">
              Frases{' '}
              <span className="ml-1.5 font-mono text-[11.5px] font-medium text-muted-foreground">
                {variant.sentences.length}
              </span>
            </b>
            <Button id="edit-full-text" variant="ghost" size="sm" className="max-desk:min-h-11" onClick={openFullText}>
              <Edit3 aria-hidden />
              Editar texto completo
            </Button>
          </div>
          {hasSentences ? (
            <SentenceList
              sentences={variant.sentences}
              onChange={setSentences}
              emptyFocusId="edit-full-text"
              draftKey={draftKey}
              draftText={draftText}
              onStartEdit={startEdit}
              onDraft={typeDraft}
              onApplyDraft={applyDraft}
              onDiscardDraft={discardDraft}
            />
          ) : (
            <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
              Esta variante não tem frases. Use “Editar texto completo” para colar o texto.
            </p>
          )}
          <p className="mt-2 text-[12.5px] text-muted-foreground">
            Clique numa frase para juntar, dividir, editar ou apagar. A linha dupla marca o fim do parágrafo.
          </p>
          {errors?.sentences !== undefined && <FieldError id="variant-sentences-error">{errors.sentences}</FieldError>}
        </div>
      )}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogTitle>Dividir de novo?</AlertDialogTitle>
          <AlertDialogDescription>
            {lost === 1
              ? lostMarks
                ? 'As frases serão refeitas, e a tradução, a nota e a marcação de 1 frase serão perdidas. A tradução completa continua.'
                : 'As frases serão refeitas, e a tradução e a nota de 1 frase serão perdidas. A tradução completa continua.'
              : lostMarks
                ? `As frases serão refeitas, e as traduções, notas e marcações de ${lost} frases serão perdidas. A tradução completa continua.`
                : `As frases serão refeitas, e as traduções e notas de ${lost} frases serão perdidas. A tradução completa continua.`}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel className={TOUCH}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className={cn(TOUCH, 'bg-destructive text-card hover:bg-destructive/90')}
              onClick={() => {
                setConfirming(false);
                divide();
              }}
            >
              Dividir de novo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
