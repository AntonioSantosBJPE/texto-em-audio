import { useStore } from '@tanstack/react-form';
import { Wand } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type Distribution, distributeTranslation } from '@/domain/sentences';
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
      {/* A CSP não deixa `style` inline: o <progress> nativo leva o valor sem ele. */}
      <progress
        aria-hidden
        max={Math.max(total, 1)}
        value={done}
        className="mt-1.5 h-1.5 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-foreground [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-foreground"
      />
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
  onDistribute: () => void;
  notice: ReactNode;
};

const SKIPPED_SHOWN = 3;

// O aviso depois de distribuir: o que foi preenchido, o que ficou de fora e como desfazer.
function DistributeNotice({ distribution, onUndo }: { distribution: Distribution; onUndo: () => void }) {
  const { fills, result } = distribution;
  if (result.kind === 'none') {
    return (
      <Notice>
        <span>
          <b>Nada foi preenchido.</b> O texto tem {plural(result.sentences, 'frase', 'frases')} e a tradução tem{' '}
          {result.translated}.
        </span>
        <span>Ponha uma frase por linha na tradução completa, na mesma ordem, e tente de novo.</span>
      </Notice>
    );
  }
  const skipped = result.kind === 'paragraphs' ? result.skipped : [];
  const hidden = skipped.length - SKIPPED_SHOWN;
  return (
    <Notice>
      <span>
        {fills.length > 0 ? (
          `${plural(fills.length, 'frase preenchida', 'frases preenchidas')}. Revise antes de salvar.`
        ) : (
          <b>Nada foi preenchido.</b>
        )}
      </span>
      {skipped.slice(0, SKIPPED_SHOWN).map((item) => (
        <span key={item.paragraph}>
          <b>Parágrafo {item.paragraph}</b> ficou de fora: tem {plural(item.sentences, 'frase', 'frases')} no texto e{' '}
          {item.translated} na tradução.
        </span>
      ))}
      {hidden > 0 && <span>e mais {plural(hidden, 'parágrafo', 'parágrafos')}</span>}
      {fills.length > 0 && (
        <div className="flex gap-1.5">
          <Button id="distribute-undo" variant="outline" size="sm" className="max-desk:min-h-11" onClick={onUndo}>
            Desfazer
          </Button>
        </div>
      )}
    </Notice>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="mt-2.5 grid gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-[13.5px] leading-[1.45]"
    >
      {children}
    </div>
  );
}

function FullTranslation({ variant, error, lang, onChange, onDistribute, notice }: FullProps) {
  const total = variant.sentences.length;
  const canDistribute = variant.fullTranslation.trim() !== '' && countTranslated(variant.sentences) < total;
  const hint =
    total === 0
      ? 'Divida o texto em frases no passo 1 para distribuir.'
      : countTranslated(variant.sentences) === total
        ? 'Todas as frases já têm tradução.'
        : 'Separa a tradução completa em frases e preenche só as que estão vazias. Você revisa antes de salvar.';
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
        <Button
          id="distribute"
          variant="outline"
          size="sm"
          className="mt-2 w-full max-desk:min-h-11"
          disabled={!canDistribute}
          onClick={onDistribute}
        >
          <Wand aria-hidden />
          Distribuir nas frases vazias
        </Button>
        <p className="mt-2 text-[12.5px] text-muted-foreground">{hint}</p>
        {notice}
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
  const [refocusDistribute, setRefocusDistribute] = useState(0);
  useEffect(() => {
    if (refocusDistribute > 0) document.getElementById('distribute')?.focus();
  }, [refocusDistribute]);
  // Distribuir que preenche tudo desliga o botão e o foco cairia no body: vai para "Desfazer".
  const [focusUndo, setFocusUndo] = useState(0);
  useEffect(() => {
    if (focusUndo === 0) return;
    const active = document.activeElement;
    const button = document.getElementById('distribute') as HTMLButtonElement | null;
    if (active === null || active === document.body || (active === button && button.disabled)) {
      document.getElementById('distribute-undo')?.focus();
    }
  }, [focusUndo]);
  // O aviso é da variante em que se distribuiu: trocar de variante o fecha (as marcas ficam).
  const [distribution, setDistribution] = useState<{ variantKey: string; value: Distribution } | null>(null);
  const latest = useRef(sentences);
  latest.current = sentences;

  const update = useStableCallback(
    (key: string, change: Partial<Pick<SentenceItem, 'translation' | 'note' | 'suggested'>>) =>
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
        update(key, { translation: value, suggested: false });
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

  function distribute() {
    if (variant === undefined) return;
    const result = distributeTranslation(variant.sentences, variant.fullTranslation);
    setDistribution({ variantKey: variant.key, value: result });
    if (result.fills.length === 0) return;
    setFocusUndo((count) => count + 1);
    const texts = new Map(result.fills.map((fill) => [fill.index, fill.text]));
    editor.updateVariant(variant.key, (current) => ({
      ...current,
      sentences: current.sentences.map((item, index) => {
        const text = texts.get(index);
        return text === undefined ? item : { ...item, translation: text, suggested: true };
      }),
    }));
  }

  // "Desfazer" esvazia só as frases que ainda estão marcadas; o botão some, então o foco volta a "Distribuir".
  function undo() {
    editor.updateVariant(variantKey, (current) => ({
      ...current,
      sentences: current.sentences.map((item) =>
        item.suggested === true ? { ...item, translation: '', suggested: false } : item,
      ),
    }));
    setDistribution(null);
    setRefocusDistribute((count) => count + 1);
  }

  // Depois de salvar (ou de editar todas as sugeridas) o aviso de revisão não faz mais sentido.
  const pending = sentences.some((item) => item.suggested === true);
  const shown = distribution?.variantKey === variantKey ? distribution.value : null;
  const showNotice = shown !== null && (shown.fills.length === 0 || pending);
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
            setDistribution(null);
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
            onDistribute={distribute}
            notice={showNotice && shown !== null ? <DistributeNotice distribution={shown} onUndo={undo} /> : null}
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
