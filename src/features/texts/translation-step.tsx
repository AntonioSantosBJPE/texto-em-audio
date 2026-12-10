import { useStore } from '@tanstack/react-form';
import { useMemo, useRef, useState } from 'react';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Textarea } from '@/shared/ui/textarea';
import { countTranslated, nextUntranslated, type SentenceItem, type Step, type VariantState } from './editor-model';
import { FieldError, TOUCH } from './form-parts';
import { type TranslationActions, TranslationRow } from './translation-row';
import type { useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function VariantTabs({
  variants,
  currentKey,
  onSelect,
}: {
  variants: VariantState[];
  currentKey: string;
  onSelect: (key: string) => void;
}) {
  return (
    <fieldset className="m-0 inline-flex max-w-full min-w-0 overflow-auto rounded-[10px] border-0 bg-muted p-[3px] justify-self-start">
      <legend className="sr-only">Variante</legend>
      {variants.map((variant) => (
        <button
          key={variant.key}
          type="button"
          aria-pressed={variant.key === currentKey}
          className={cn(
            'cursor-pointer rounded-[7px] px-1.5 py-2 text-xs font-semibold whitespace-nowrap text-muted-foreground max-desk:min-h-11 desk:px-3.5 desk:text-[12.5px]',
            variant.key === currentKey && 'bg-card text-foreground shadow-card',
          )}
          onClick={() => onSelect(variant.key)}
        >
          {variant.label}{' '}
          <span className="ml-0.5 font-mono text-[11px] font-medium desk:ml-1 desk:text-[11.5px]">
            {countTranslated(variant.sentences)}/{variant.sentences.length}
          </span>
        </button>
      ))}
    </fieldset>
  );
}

function Progress({ sentences, onNextMissing }: { sentences: SentenceItem[]; onNextMissing: () => void }) {
  const total = sentences.length;
  const done = countTranslated(sentences);
  const missing = total - done;
  return (
    <div className="grid gap-1 rounded-xl border border-border bg-card px-3.5 py-3 desk:gap-1.5 desk:p-3.5">
      <div className="font-read text-[22px] leading-none font-medium desk:text-[28px]">
        {done}
        <span className="ml-1 font-mono text-[13px] font-medium text-muted-foreground">
          / {plural(total, 'frase traduzida', 'frases traduzidas')}
        </span>
      </div>
      <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
        <i className="block h-full bg-foreground" style={{ width: `${total === 0 ? 0 : (done / total) * 100}%` }} />
      </div>
      <div className="flex min-h-8 items-center justify-between gap-2 text-[13px]">
        {missing > 0 ? (
          <>
            <span>{missing === 1 ? 'Falta 1' : `Faltam ${missing}`}</span>
            <Button variant="ghost" size="sm" className="max-desk:min-h-11" onClick={onNextMissing}>
              Próxima sem tradução
            </Button>
          </>
        ) : (
          <span>Tudo traduzido</span>
        )}
      </div>
    </div>
  );
}

type FullProps = {
  variant: VariantState;
  error: string | undefined;
  lang: string;
  onChange: (value: string) => void;
};

function FullTranslation({ variant, error, lang, onChange }: FullProps) {
  const [open, setOpen] = useState(false);
  // No celular o bloco fica recolhido; com erro nele, abre para o foco chegar.
  const shown = open || error !== undefined;
  return (
    <div className="rounded-xl border border-border bg-card max-desk:px-3.5 desk:border-0 desk:bg-transparent">
      <button
        type="button"
        aria-expanded={shown}
        aria-controls="full-translation-panel"
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 text-left text-sm font-semibold desk:hidden"
        onClick={() => setOpen(!shown)}
      >
        Tradução completa
        <span className="ml-auto font-mono text-[11.5px] font-medium text-muted-foreground">opcional</span>
        <span aria-hidden className="font-mono text-lg text-muted-foreground">
          {shown ? '−' : '+'}
        </span>
      </button>
      <div className="mb-1.5 flex items-baseline justify-between max-desk:hidden">
        <b className="text-[13px] font-semibold">Tradução completa</b>
        <span className="font-mono text-[11.5px] font-medium text-muted-foreground">opcional</span>
      </div>
      <div id="full-translation-panel" className={cn('max-desk:pb-3.5', !shown && 'max-desk:hidden')}>
        <Textarea
          id="full-translation"
          lang={lang}
          aria-label="Tradução completa"
          placeholder="Cole ou escreva a tradução do texto inteiro…"
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : 'full-translation-error'}
          className="min-h-[170px] bg-background text-[15px] leading-[1.6] desk:min-h-[220px] desk:bg-card"
          value={variant.fullTranslation}
          onChange={(event) => onChange(event.target.value)}
        />
        {error !== undefined && <FieldError id="full-translation-error">{error}</FieldError>}
      </div>
    </div>
  );
}

export function TranslationStep({ editor, onStep }: { editor: Editor; onStep: (step: Step) => void }) {
  const variants = useStore(editor.form.store, (state) => state.values.variants);
  const language = useStore(editor.form.store, (state) => state.values.language);
  const translationLanguage = useStore(editor.form.store, (state) => state.values.translationLanguage);
  const variant = variants.find((item) => item.key === editor.currentKey) ?? variants[0];
  const variantKey = variant?.key ?? '';
  const sentences = variant?.sentences;
  // A última frase em que a pessoa esteve: "Próxima sem tradução" segue dali.
  const last = useRef(-1);
  const latest = useRef(sentences);
  latest.current = sentences;

  const update = useStableCallback((key: string, change: Partial<Pick<SentenceItem, 'translation' | 'note'>>) =>
    editor.updateVariant(variantKey, (current) => ({
      ...current,
      sentences: current.sentences.map((item) => (item.key === key ? { ...item, ...change } : item)),
    })),
  );
  const focusAt = (index: number) => {
    const item = latest.current?.[index];
    const field = item === undefined ? null : document.getElementById(`translation-${item.key}`);
    if (!(field instanceof HTMLTextAreaElement)) return;
    last.current = index;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  };
  const focusAtStable = useStableCallback(focusAt);
  const clearError = useStableCallback(editor.clearSentenceError);

  const actions = useMemo<TranslationActions>(
    () => ({
      setTranslation: (key, value) => {
        update(key, { translation: value });
        clearError(variantKey, key, 'translation');
      },
      setNote: (key, value) => {
        update(key, { note: value });
        clearError(variantKey, key, 'note');
      },
      move: (key, delta) => {
        const index = latest.current?.findIndex((item) => item.key === key) ?? -1;
        if (index !== -1) focusAtStable(index + delta);
      },
    }),
    [update, focusAtStable, clearError, variantKey],
  );

  if (variant === undefined || sentences === undefined) return null;
  const errors = editor.errors.variants[variantKey];
  const multi = variants.length > 1;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-[18px]">
      {multi && (
        <VariantTabs
          variants={variants}
          currentKey={variantKey}
          onSelect={(key) => {
            last.current = -1;
            editor.setCurrentKey(key);
          }}
        />
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3.5 desk:grid-cols-[290px_minmax(0,1fr)] desk:gap-5">
        <aside className="grid gap-3 desk:sticky desk:top-3">
          {sentences.length > 0 && (
            <Progress
              sentences={sentences}
              onNextMissing={() => {
                const index = nextUntranslated(sentences, last.current);
                if (index !== -1) focusAt(index);
              }}
            />
          )}
          <FullTranslation
            variant={variant}
            error={errors?.fullTranslation}
            lang={translationLanguage}
            onChange={(value) => {
              editor.updateVariant(variantKey, (current) => ({ ...current, fullTranslation: value }));
              editor.clearVariantError(variantKey, 'fullTranslation');
            }}
          />
        </aside>
        {sentences.length === 0 ? (
          <div className="grid justify-items-center gap-2.5 rounded-[14px] border border-dashed border-border px-5 py-9 text-center">
            <b className="font-read text-xl leading-tight font-medium">Esta variante ainda não tem frases</b>
            <span className="text-[13px] text-muted-foreground">Cole o texto e divida em frases no passo 1.</span>
            <Button variant="outline" className={TOUCH} onClick={() => onStep(1)}>
              Ir para o passo 1
            </Button>
          </div>
        ) : (
          <ol
            aria-label="Frases"
            className="grid gap-2"
            onFocus={(event) => {
              const row =
                event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-index]') : null;
              if (row !== null) last.current = Number(row.dataset.index);
            }}
          >
            {sentences.map((item, index) => (
              <TranslationRow
                key={item.key}
                item={item}
                index={index}
                paragraphBreak={item.endsParagraph && index < sentences.length - 1}
                errors={errors?.fields?.[item.key]}
                language={language}
                translationLanguage={translationLanguage}
                actions={actions}
              />
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
