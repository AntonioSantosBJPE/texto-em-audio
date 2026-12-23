import { useStore } from '@tanstack/react-form';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { normalizeTag, TAG_MAX_LENGTH, TAGS_MAX } from '@/domain/tags';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { FieldError, FieldLabel, TOUCH } from './form-parts';
import type { useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;

const CHIP =
  'inline-flex h-7 items-center gap-[5px] rounded-[7px] px-[9px] font-mono text-xs font-medium max-desk:min-h-11';

export function TagsSection({ editor, userTags }: { editor: Editor; userTags: readonly string[] }) {
  const { form, errors } = editor;
  const tags = useStore(form.store, (state) => state.values.tags);
  const draft = useStore(form.store, (state) => state.values.tagDraft);
  const [full, setFull] = useState(false);

  // A sugestão não vem do campo: o que se estava digitando fica.
  function add(raw: string, { keepDraft = false } = {}) {
    const tag = normalizeTag(raw);
    const current = form.state.values.tags;
    if (tag !== '' && !current.includes(tag)) {
      if (current.length >= TAGS_MAX) {
        setFull(true);
        return;
      }
      form.setFieldValue('tags', [...current, tag]);
      editor.markEdited('tags');
    }
    setFull(false);
    if (!keepDraft) form.setFieldValue('tagDraft', '');
  }

  function remove(tag: string) {
    form.setFieldValue(
      'tags',
      form.state.values.tags.filter((item) => item !== tag),
    );
    setFull(false);
    editor.markEdited('tags');
    document.getElementById('text-tag')?.focus();
  }

  const suggestions = userTags.filter((tag) => !tags.includes(tag));
  const problem = full ? `Use até ${TAGS_MAX} tags.` : errors.tags;

  return (
    <div>
      <FieldLabel htmlFor="text-tag" hint={`${tags.length}/${TAGS_MAX}`}>
        Tags
      </FieldLabel>
      <div className="flex gap-2">
        <Input
          id="text-tag"
          name="tagDraft"
          autoComplete="off"
          className={cn('min-w-0 flex-1 max-desk:h-11', problem !== undefined && 'border-destructive')}
          placeholder="ex.: iniciante"
          maxLength={TAG_MAX_LENGTH}
          value={draft}
          aria-invalid={problem !== undefined}
          aria-describedby={problem === undefined ? undefined : 'text-tag-error'}
          onChange={(event) => {
            form.setFieldValue('tagDraft', event.target.value);
            setFull(false);
            editor.markEdited('tags');
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            add(draft);
          }}
        />
        <Button variant="outline" className={TOUCH} onClick={() => add(draft)}>
          Adicionar
        </Button>
      </div>
      {problem !== undefined && <FieldError id="text-tag-error">{problem}</FieldError>}
      {tags.length > 0 && (
        <ul className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Tags do texto">
          {tags.map((tag) => (
            <li key={tag}>
              <button
                type="button"
                className={cn(CHIP, 'cursor-pointer border border-transparent bg-muted text-foreground')}
                aria-label={`Remover tag ${tag}`}
                onClick={() => remove(tag)}
              >
                #{tag}
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {suggestions.length > 0 && (
        <ul className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Tags já usadas">
          <li className="font-mono text-[11.5px] font-medium text-muted-foreground" aria-hidden>
            já usadas:
          </li>
          {suggestions.map((tag) => (
            <li key={tag}>
              <button
                type="button"
                className={cn(CHIP, 'cursor-pointer border border-dashed border-border text-muted-foreground')}
                aria-label={`Adicionar tag ${tag}`}
                onClick={() => {
                  add(tag, { keepDraft: true });
                  // A sugestão some ao entrar.
                  document.getElementById('text-tag')?.focus();
                }}
              >
                <Plus className="size-3" aria-hidden />
                {tag}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
