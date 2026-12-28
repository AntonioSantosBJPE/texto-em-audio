import { Link } from '@tanstack/react-router';
import { Info, Shuffle } from 'lucide-react';
import { useState } from 'react';
import type { DeckText } from '@/domain/review-queue';
import { SCOPE_MAX_TEXTS, scopeParams } from '@/domain/review-scope';
import { numberLabel, pluralWord } from '@/shared/lib/labels';
import { cn } from '@/shared/lib/utils';
import { Button, buttonVariants } from '@/shared/ui/button';
import { FirstFew } from './first-few';
import { cardsLabel } from './next-review';
import { PickList } from './pick-list';

const LIST = 'estudo-livre';
const WIDE = 'mt-3 min-h-11 w-full gap-1.5';

// Escolha dos textos do estudo livre (spec 2.1c, D5): os que têm mais cards prontos primeiro, 5 à vista.
export function FreePanel({ texts, className }: { texts: readonly DeckText[]; className: string }) {
  const [marked, setMarked] = useState<number[]>([]);
  const ready = texts.filter((text) => text.free > 0).sort((a, b) => b.free - a.free || a.number - b.number);
  const chosen = ready.filter((text) => marked.includes(text.number)).slice(0, SCOPE_MAX_TEXTS);
  const total = chosen.reduce((sum, text) => sum + text.free, 0);
  return (
    <section className={className} tabIndex={-1} aria-labelledby={`${LIST}-titulo`}>
      <div className="flex items-center justify-between gap-2">
        <h2 id={`${LIST}-titulo`} className="m-0 font-sans text-[15px] font-semibold">
          Estudo livre
        </h2>
        <span className="flex items-center gap-1 font-mono text-[11.5px] font-medium text-muted-foreground">
          <Shuffle aria-hidden="true" className="hidden size-[13px] desk:block" />
          embaralhado
        </span>
      </div>
      {ready.length === 0 ? (
        <p className="m-0 mt-3 text-[13px] text-muted-foreground">
          Os cards destes textos esperam tradução ou marcação.
        </p>
      ) : (
        <>
          <p className="m-0 mt-1.5 hidden text-[13px] text-muted-foreground desk:block">
            Revise os cards de textos específicos a qualquer hora, mesmo os que não venceram.
          </p>
          <FirstFew items={ready} idOf={(text) => `${LIST}-${text.number}`}>
            {(visible) => (
              <PickList
                legend="Textos do estudo livre"
                type="checkbox"
                name={LIST}
                items={visible.map((text) => ({
                  value: String(text.number),
                  label: `${numberLabel(text.number)} · ${text.title}`,
                  detail: (
                    <>
                      {text.free}
                      <span className="sr-only desk:not-sr-only"> {pluralWord(text.free, 'card', 'cards')}</span>
                    </>
                  ),
                  checked: marked.includes(text.number),
                }))}
                onChange={(value, checked) =>
                  setMarked((current) =>
                    checked ? [...current, Number(value)] : current.filter((n) => n !== Number(value)),
                  )
                }
              />
            )}
          </FirstFew>
          <p className="m-0 mt-3 flex items-start gap-2 rounded-lg bg-muted px-3 py-2.5 text-[13px] leading-[1.45] text-muted-foreground">
            <Info aria-hidden="true" className="mt-px size-4 shrink-0" />
            <span>
              <b className="text-foreground">Não altera o agendamento.</b>{' '}
              <span className="desk:hidden">Conta só no histórico.</span>
              <span className="hidden desk:inline">
                Respostas do estudo livre contam só no histórico; a revisão de hoje continua igual.
              </span>
            </span>
          </p>
          {total > 0 ? (
            <Link
              to="/cards/estudo-livre"
              search={scopeParams({ kind: 'texts', numbers: chosen.map((text) => text.number).sort((a, b) => a - b) })}
              className={cn(buttonVariants({ variant: 'outline' }), WIDE)}
            >
              <Shuffle aria-hidden="true" className="size-4" />
              Estudar {cardsLabel(total)}
            </Link>
          ) : (
            <Button variant="outline" aria-disabled="true" className={cn(WIDE, 'opacity-55')}>
              <Shuffle aria-hidden="true" className="size-4" />
              Escolha um texto
            </Button>
          )}
        </>
      )}
    </section>
  );
}
