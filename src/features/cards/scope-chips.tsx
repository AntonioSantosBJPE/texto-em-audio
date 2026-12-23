import { ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { DeckText } from '@/domain/review-queue';
import type { ReviewScope } from '@/domain/review-scope';
import { CHIP, CHIP_ON, FOREGROUND_COLOR } from '@/shared/components/filter-chip';
import { cn } from '@/shared/lib/utils';
import type { ScopeDialogKind } from './scope-dialog';
import { type CountFor, tagOptions } from './scope-options';

const TAGS_SHOWN = 5;
const MORE_ID = 'escopo-mais-tags';
const TEXTS_ID = 'escopo-textos';

// Os diálogos vêm à parte, já ao montar a tela: sem rede eles abrem do mesmo jeito.
function useScopeDialog() {
  const [loaded, setLoaded] = useState<typeof import('./scope-dialog') | null>(null);
  const load = useCallback(() => {
    // Falhou: o próximo toque tenta de novo.
    void import('./scope-dialog').then(setLoaded).catch(() => undefined);
  }, []);
  useEffect(load, [load]);
  return { Dialog: loaded?.ScopeDialog, load };
}

export function ScopeChips({
  texts,
  queueFor,
  scope,
  onChange,
}: {
  texts: readonly DeckText[];
  queueFor: CountFor;
  scope: ReviewScope;
  onChange: (scope: ReviewScope) => void;
}) {
  const [open, setOpen] = useState<ScopeDialogKind | null>(null);
  const [opener, setOpener] = useState(TEXTS_ID);
  const { Dialog, load } = useScopeDialog();
  const tags = tagOptions(texts, queueFor);
  const shown = tags.slice(0, TAGS_SHOWN).map((option) => option.tag);
  // A tag escolhida fora das primeiras toma o lugar de "Mais tags" e segue abrindo a lista.
  const extra = scope.kind === 'tag' && !shown.includes(scope.tag) ? scope.tag : null;
  const choose = (kind: ScopeDialogKind, from: string) => {
    load();
    setOpener(from);
    setOpen(kind);
  };
  const chip = (pressed: boolean) => cn(CHIP, FOREGROUND_COLOR, pressed && CHIP_ON);
  const textsLabel =
    scope.kind !== 'texts'
      ? 'Escolher textos'
      : scope.numbers.length === 1
        ? '1 texto'
        : `${scope.numbers.length} textos`;

  return (
    <>
      <fieldset className="m-0 mt-3.5 flex min-w-0 flex-wrap gap-x-1.5 gap-y-3 border-0 p-0 desk:gap-y-1.5">
        <legend className="sr-only">Escopo</legend>
        <button
          type="button"
          className={chip(scope.kind === 'all')}
          aria-pressed={scope.kind === 'all'}
          onClick={() => onChange({ kind: 'all' })}
        >
          Todos
        </button>
        {shown.map((tag) => {
          const pressed = scope.kind === 'tag' && scope.tag === tag;
          return (
            <button
              key={tag}
              type="button"
              className={chip(pressed)}
              aria-pressed={pressed}
              onClick={() => onChange({ kind: 'tag', tag })}
            >
              #{tag}
            </button>
          );
        })}
        {tags.length > TAGS_SHOWN && (
          <button
            key="more"
            id={MORE_ID}
            type="button"
            className={chip(extra !== null)}
            aria-haspopup="dialog"
            aria-pressed={extra === null ? undefined : true}
            onClick={() => choose('tag', MORE_ID)}
          >
            {extra === null ? (
              'Mais tags'
            ) : (
              <>
                #{extra}
                <ChevronDown aria-hidden="true" className="size-3.5" />
              </>
            )}
          </button>
        )}
        <button
          id={TEXTS_ID}
          type="button"
          className={chip(scope.kind === 'texts')}
          aria-haspopup="dialog"
          aria-pressed={scope.kind === 'texts'}
          onClick={() => choose('texts', TEXTS_ID)}
        >
          {textsLabel}
        </button>
      </fieldset>
      {Dialog && (
        <Dialog
          kind={open}
          texts={texts}
          queueFor={queueFor}
          scope={scope}
          returnFocusTo={opener}
          onClose={() => setOpen(null)}
          onUse={(next) => {
            onChange(next);
            setOpen(null);
          }}
        />
      )}
    </>
  );
}
