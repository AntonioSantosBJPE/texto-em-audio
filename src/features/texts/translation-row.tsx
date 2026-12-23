import { File as NoteIcon } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { normalizeTranslation } from '@/domain/texts';
import { cn } from '@/shared/lib/utils';
import { Textarea } from '@/shared/ui/textarea';
import type { SentenceErrors, SentenceItem } from './editor-model';
import { FieldError } from './form-parts';

// Ações da linha: identidade fixa, recebem a chave da frase (a lista muda, a função não).
export type TranslationActions = {
  setTranslation: (key: string, value: string) => void;
  setNote: (key: string, value: string) => void;
  // Enter na tradução vai à próxima frase (+1); Shift+Enter, à anterior (-1).
  move: (key: string, delta: 1 | -1) => void;
};

type Props = {
  item: SentenceItem;
  index: number;
  // Linha dupla depois do fim de parágrafo (menos na última frase).
  paragraphBreak: boolean;
  errors: SentenceErrors | undefined;
  language: string;
  translationLanguage: string;
  actions: TranslationActions;
};

// Onde o navegador ainda não cresce o campo sozinho, o campo cresce por aqui.
const NATIVE_GROW =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');

function grow(element: HTMLTextAreaElement | null) {
  if (element === null || NATIVE_GROW) return;
  element.style.height = 'auto';
  element.style.height = `${element.scrollHeight + 2}px`;
}

const AREA =
  'min-h-10 max-desk:min-h-11 resize-none overflow-hidden rounded-[9px] bg-background px-[11px] py-2 text-[15.5px] leading-[1.45] [field-sizing:content]';

// Uma frase do passo 2. Memoizada: digitar numa frase não redesenha as outras.
export const TranslationRow = memo(function TranslationRow({
  item,
  index,
  paragraphBreak,
  errors,
  language,
  translationLanguage,
  actions,
}: Props) {
  const { key } = item;
  const [noteOpen, setNoteOpen] = useState(item.note !== '');
  const translation = useRef<HTMLTextAreaElement>(null);
  const note = useRef<HTMLTextAreaElement>(null);
  const focusNote = useRef(false);
  const number = String(index + 1).padStart(2, '0');

  // biome-ignore lint/correctness/useExhaustiveDependencies: o texto muda a altura do campo
  useLayoutEffect(() => grow(translation.current), [item.translation]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: o texto muda a altura do campo
  useLayoutEffect(() => grow(note.current), [item.note, noteOpen]);
  useEffect(() => {
    if (noteOpen && focusNote.current) {
      focusNote.current = false;
      note.current?.focus();
    }
  }, [noteOpen]);

  const translationError = errors?.translation;
  const noteError = errors?.note;

  return (
    <li
      data-index={index}
      className={cn(
        'relative grid grid-cols-[22px_minmax(0,1fr)] gap-2 rounded-xl border border-border bg-card p-3 focus-within:border-muted-foreground desk:grid-cols-[26px_minmax(0,1fr)] desk:gap-2.5 desk:px-3.5 desk:py-3',
        paragraphBreak &&
          "mb-3.5 after:pointer-events-none after:absolute after:inset-x-0 after:-bottom-[13px] after:border-b-[3px] after:border-double after:border-border after:content-['']",
      )}
    >
      <span className="pt-[3px] font-mono text-[11.5px] font-medium text-muted-foreground">{number}</span>
      <div className="min-w-0">
        <p lang={language} className="mb-2 font-read text-base leading-[1.4] [overflow-wrap:anywhere] desk:text-[17px]">
          {item.original}
        </p>
        <Textarea
          ref={translation}
          id={`translation-${key}`}
          name={`translation.${index}`}
          autoComplete="off"
          rows={1}
          lang={translationLanguage}
          enterKeyHint="next"
          placeholder="Tradução…"
          aria-label={`Tradução da frase ${index + 1}`}
          aria-invalid={translationError !== undefined}
          aria-describedby={
            [
              translationError === undefined ? '' : `translation-${key}-error`,
              item.suggested === true ? `suggested-${key}` : '',
            ]
              .filter(Boolean)
              .join(' ') || undefined
          }
          className={cn(
            AREA,
            item.translation.trim() === '' && 'border-dashed border-muted-foreground',
            item.suggested === true &&
              'border-[color-mix(in_oklab,var(--phase-praticar)_45%,var(--border))] bg-highlight-soft',
          )}
          value={item.translation}
          onChange={(event) => {
            const value = event.target.value;
            actions.setTranslation(key, /[\r\n]/.test(value) ? normalizeTranslation(value) : value);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            actions.move(key, event.shiftKey ? -1 : 1);
          }}
        />
        {item.suggested === true && (
          <span
            id={`suggested-${key}`}
            className="mt-1.5 block font-mono text-[11px] font-medium text-[color-mix(in_oklab,var(--phase-praticar)_70%,var(--foreground))]"
          >
            sugerida · confira
          </span>
        )}
        {translationError !== undefined && (
          <FieldError id={`translation-${key}-error`} className="mt-2">
            {translationError}
          </FieldError>
        )}
        {noteOpen ? (
          <div className="mt-2 rounded-r-[9px] border-l-[3px] border-border bg-muted/55 px-2.5 py-2">
            <b className="text-xs font-semibold text-muted-foreground">Nota</b>
            <Textarea
              ref={note}
              id={`note-${key}`}
              name={`note.${index}`}
              autoComplete="off"
              rows={1}
              lang={translationLanguage}
              placeholder="Explicação de estrutura ou uso…"
              aria-label={`Nota da frase ${index + 1}`}
              aria-invalid={noteError !== undefined}
              aria-describedby={noteError === undefined ? undefined : `note-${key}-error`}
              className="min-h-10 max-desk:min-h-11 rounded-none border-0 bg-transparent px-0 pt-0.5 pb-0 font-sans text-sm leading-[1.45] [field-sizing:content] focus-visible:outline-0"
              value={item.note}
              onChange={(event) => actions.setNote(key, event.target.value)}
              onBlur={() => {
                // Nota esvaziada some ao sair do campo.
                if (item.note.trim() !== '') return;
                if (item.note !== '') actions.setNote(key, '');
                setNoteOpen(false);
              }}
            />
            {noteError !== undefined && (
              <FieldError id={`note-${key}-error`} className="mt-1">
                {noteError}
              </FieldError>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="mt-1.5 inline-flex cursor-pointer items-center gap-[5px] rounded-md py-0.5 text-[12.5px] font-semibold text-muted-foreground hover:text-foreground max-desk:min-h-11"
            onClick={() => {
              focusNote.current = true;
              setNoteOpen(true);
            }}
          >
            <NoteIcon aria-hidden className="size-[13px]" />
            Adicionar nota
          </button>
        )}
      </div>
    </li>
  );
});
