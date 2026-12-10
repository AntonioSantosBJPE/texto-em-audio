import { type ReactNode, useEffect } from 'react';
import type { TextDocument } from '@/domain/texts';
import { normalizeSourceUrl } from '@/domain/texts';
import { LanguageSelect } from '@/shared/components/language-select';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Textarea } from '@/shared/ui/textarea';
import type { EditorSource } from './editor-model';
import { FieldError, FieldLabel, TOUCH } from './form-parts';
import { TagsSection } from './tags-section';
import { type SaveStatus, STATUS_LABELS, useTextEditor } from './use-text-editor';
import { VariantsSection } from './variants-section';

const STATUS_DOT: Record<SaveStatus, string> = {
  nothing: 'before:bg-border',
  dirty: 'before:bg-phase-praticar',
  saving: 'before:bg-border',
  saved: 'before:bg-phase-dominar',
  failed: 'before:bg-destructive',
};

export type TextEditorProps = {
  source: EditorSource;
  // Tags já usadas pela pessoa (sugestões clicáveis).
  userTags: readonly string[];
  // Link de volta para Textos: é da rota (uma feature não importa o roteador na tela).
  crumb: ReactNode;
  onSaved?: (text: TextDocument) => void;
  onDirtyChange?: (dirty: boolean) => void;
};

export function TextEditor({ source, userTags, crumb, onSaved, onDirtyChange }: TextEditorProps) {
  const editor = useTextEditor({ source, ...(onSaved === undefined ? {} : { onSaved }) });
  const { form, meta, status, errors } = editor;
  const isNew = !meta.hasSaved && source.kind === 'new';

  useEffect(() => {
    onDirtyChange?.(meta.dirty);
  }, [meta.dirty, onDirtyChange]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-[18px]">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {crumb}
          <h1 className="t-display mt-1 max-desk:text-[28px]">{isNew ? 'Novo texto' : 'Editar texto'}</h1>
        </div>
        {meta.number !== null && (
          <span className="font-mono text-[11.5px] font-medium text-muted-foreground">
            #{String(meta.number).padStart(3, '0')}
          </span>
        )}
      </header>

      {meta.deleted && (
        <div
          role="alert"
          className="grid gap-2 rounded-xl border border-destructive/45 bg-destructive/8 px-3.5 py-3 text-sm"
        >
          <b>Este texto foi apagado.</b>
          <span>O que você fez aqui continua na tela, mas não pode mais ser salvo. Copie o que quiser guardar.</span>
        </div>
      )}

      {meta.conflict !== null && (
        <div
          role="alert"
          className="grid gap-2 rounded-xl border border-destructive/45 bg-destructive/8 px-3.5 py-3 text-sm"
        >
          <b>Este texto foi salvo em outra aba.</b>
          <span>O que você fez aqui continua na tela, mas ainda não foi salvo.</span>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="max-desk:min-h-11" onClick={() => void editor.loadSaved()}>
              Carregar a versão salva
            </Button>
            <Button variant="outline" size="sm" className="max-desk:min-h-11" onClick={editor.saveMine}>
              Salvar a minha
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 desk:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <form.Field name="title">
          {(field) => (
            <div>
              <FieldLabel htmlFor="text-title">Título</FieldLabel>
              <Input
                id="text-title"
                className={cn('max-desk:h-11', errors.title !== undefined && 'border-destructive')}
                value={field.state.value}
                aria-invalid={errors.title !== undefined}
                aria-describedby={errors.title === undefined ? undefined : 'text-title-error'}
                onChange={(event) => {
                  field.handleChange(event.target.value);
                  editor.markEdited('title');
                }}
              />
              {errors.title !== undefined && <FieldError id="text-title-error">{errors.title}</FieldError>}
            </div>
          )}
        </form.Field>
        <form.Field name="sourceUrl">
          {(field) => (
            <div>
              <FieldLabel htmlFor="text-source" hint="opcional">
                Fonte
              </FieldLabel>
              <Input
                id="text-source"
                className={cn('max-desk:h-11', errors.sourceUrl !== undefined && 'border-destructive')}
                placeholder="https://…"
                value={field.state.value}
                aria-invalid={errors.sourceUrl !== undefined}
                aria-describedby={errors.sourceUrl === undefined ? undefined : 'text-source-error'}
                onChange={(event) => {
                  field.handleChange(event.target.value);
                  editor.markEdited('sourceUrl');
                }}
                onBlur={() => {
                  const normalized = normalizeSourceUrl(field.state.value);
                  if (typeof normalized === 'string' && normalized !== field.state.value) {
                    field.handleChange(normalized);
                    editor.markEdited('sourceUrl');
                  }
                }}
              />
              {errors.sourceUrl !== undefined && <FieldError id="text-source-error">{errors.sourceUrl}</FieldError>}
            </div>
          )}
        </form.Field>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3.5 desk:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)]">
        <form.Subscribe selector={(state) => [state.values.language, state.values.translationLanguage] as const}>
          {([language, translationLanguage]) => (
            <>
              <div>
                <FieldLabel>Idioma do texto</FieldLabel>
                <LanguageSelect
                  label="Idioma do texto"
                  value={language}
                  blocked={translationLanguage}
                  align="start"
                  triggerClassName="h-10 w-full max-desk:h-11 bg-card text-[15px] font-normal rounded-lg"
                  onChange={(next) => {
                    form.setFieldValue('language', next);
                    editor.markEdited('translationLanguage');
                  }}
                />
              </div>
              <div>
                <FieldLabel>Tradução para</FieldLabel>
                <LanguageSelect
                  label="Tradução para"
                  value={translationLanguage}
                  blocked={language}
                  align="start"
                  triggerClassName="h-10 w-full max-desk:h-11 bg-card text-[15px] font-normal rounded-lg"
                  onChange={(next) => {
                    form.setFieldValue('translationLanguage', next);
                    editor.markEdited('translationLanguage');
                  }}
                />
                {errors.translationLanguage !== undefined && (
                  <FieldError id="text-language-error">{errors.translationLanguage}</FieldError>
                )}
              </div>
            </>
          )}
        </form.Subscribe>
        <TagsSection editor={editor} userTags={userTags} />
      </div>

      <VariantsSection editor={editor} />

      <form.Field name="notes">
        {(field) => (
          <div>
            <FieldLabel htmlFor="text-notes" hint="opcional · aceita Markdown">
              Notas do texto
            </FieldLabel>
            <Textarea
              id="text-notes"
              className="min-h-[110px] font-sans text-sm leading-[1.55]"
              placeholder="Foco do texto, explicações, o que observar…"
              value={field.state.value}
              aria-invalid={errors.notes !== undefined}
              aria-describedby={errors.notes === undefined ? undefined : 'text-notes-error'}
              onChange={(event) => {
                field.handleChange(event.target.value);
                editor.markEdited('notes');
              }}
            />
            {errors.notes !== undefined && <FieldError id="text-notes-error">{errors.notes}</FieldError>}
          </div>
        )}
      </form.Field>

      <footer className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-2.5 border-t border-border bg-background px-4 py-3.5 desk:-mx-8 desk:px-8">
        <span
          role="status"
          className={cn(
            'flex items-center gap-[7px] font-mono text-xs font-medium text-muted-foreground before:size-[7px] before:rounded-full',
            STATUS_DOT[status],
            status === 'failed' && 'text-destructive',
          )}
        >
          {STATUS_LABELS[status]}
        </span>
        <Button
          id="text-save"
          className={TOUCH}
          disabled={meta.saving || meta.deleted}
          onClick={() => void editor.save()}
        >
          Salvar
        </Button>
      </footer>
    </div>
  );
}
