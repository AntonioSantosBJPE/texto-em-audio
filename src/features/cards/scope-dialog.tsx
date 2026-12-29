import { useState } from 'react';
import { type ReviewScope, SCOPE_MAX_TEXTS } from '@/domain/review-scope';
import { numberLabel } from '@/shared/lib/labels';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/shared/ui/dialog';
import { PickList } from './pick-list';
import { type CountFor, type ScopeOptionText, tagOptions, textOptions } from './scope-options';

export type ScopeDialogKind = 'tag' | 'texts';

// O que o diálogo diz sobre o número ao lado de cada item.
export type ScopeDescriptions = Record<ScopeDialogKind, string>;

type Props = {
  texts: readonly ScopeOptionText[];
  queueFor: CountFor;
  descriptions: ScopeDescriptions;
  scope: ReviewScope;
  onUse: (scope: ReviewScope) => void;
};

function Actions({ label, disabled, onUse }: { label: string; disabled: boolean; onUse: () => void }) {
  return (
    <DialogFooter>
      <DialogClose render={<Button variant="ghost" />}>Cancelar</DialogClose>
      <Button disabled={disabled} onClick={onUse}>
        {label}
      </Button>
    </DialogFooter>
  );
}

function TagChooser({ texts, queueFor, descriptions, scope, onUse }: Props) {
  const [chosen, setChosen] = useState(scope.kind === 'tag' ? scope.tag : null);
  return (
    <>
      <DialogTitle>Escolher tag</DialogTitle>
      <DialogDescription>{descriptions.tag}</DialogDescription>
      <PickList
        legend="Tags"
        type="radio"
        name="escopo-tag"
        items={tagOptions(texts, queueFor).map(({ tag, count }) => ({
          value: tag,
          label: `#${tag}`,
          detail: count,
          checked: tag === chosen,
        }))}
        onChange={setChosen}
      />
      <Actions
        label={chosen === null ? 'Usar tag' : `Usar #${chosen}`}
        disabled={chosen === null}
        onUse={() => chosen !== null && onUse({ kind: 'tag', tag: chosen })}
      />
    </>
  );
}

function TextChooser({ texts, queueFor, descriptions, scope, onUse }: Props) {
  const [chosen, setChosen] = useState<number[]>(scope.kind === 'texts' ? scope.numbers : []);
  const total = chosen.length;
  return (
    <>
      <DialogTitle>Escolher textos</DialogTitle>
      <DialogDescription>{descriptions.texts}</DialogDescription>
      <PickList
        legend="Textos"
        type="checkbox"
        name="escopo-textos"
        items={textOptions(texts, queueFor).map((text) => ({
          value: String(text.number),
          label: `${numberLabel(text.number)} · ${text.title}`,
          detail: text.count,
          checked: chosen.includes(text.number),
        }))}
        onChange={(value, checked) =>
          setChosen((current) => (checked ? [...current, Number(value)] : current.filter((n) => n !== Number(value))))
        }
      />
      <Actions
        label={total === 0 ? 'Escolha um texto' : `Usar ${total === 1 ? '1 texto' : `${total} textos`}`}
        disabled={total === 0 || total > SCOPE_MAX_TEXTS}
        onUse={() => onUse({ kind: 'texts', numbers: [...chosen].sort((a, b) => a - b) })}
      />
    </>
  );
}

// Carregado à parte (e adiantado pela tela, para abrir sem rede).
export function ScopeDialog({
  kind,
  onClose,
  returnFocusTo,
  ...props
}: Props & { kind: ScopeDialogKind | null; onClose: () => void; returnFocusTo: string }) {
  return (
    <Dialog open={kind !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent finalFocus={() => document.getElementById(returnFocusTo) ?? true}>
        {kind === 'tag' && <TagChooser {...props} />}
        {kind === 'texts' && <TextChooser {...props} />}
      </DialogContent>
    </Dialog>
  );
}
