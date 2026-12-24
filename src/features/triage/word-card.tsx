import { Check, ChevronLeft, ChevronRight, Merge } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import type { WordStatus } from '@/domain/words/count';
import { MEANING_MAX } from '@/domain/words/ops';
import type { TriageItem } from '@/domain/words/triage';
import { cn } from '@/shared/lib/utils';
import { WORD_STATUS_NAMES } from '@/shared/lib/word-colors';
import { Button } from '@/shared/ui/button';
import { Kbd, KbdGroup } from '@/shared/ui/kbd';
import { MeaningField } from '@/shared/words/meaning-field';

export const CHOICES = [
  { status: 'known', label: 'Conhecida', key: 'k' },
  { status: 'learning', label: 'Aprender', key: 'a' },
  { status: 'ignored', label: 'Ignorar', key: 'i' },
] as const satisfies readonly { status: WordStatus; label: string; key: string }[];

const actionClass =
  'min-h-12 min-w-0 justify-between gap-1.5 rounded-xl px-2 text-[13.5px] max-desk:justify-start aria-pressed:border-2 aria-pressed:border-foreground aria-pressed:bg-muted';

function Sentence({ item }: { item: TriageItem }) {
  const { original, translation } = item.sentence;
  return (
    <div className="mt-4 rounded-xl border border-border bg-background px-4 py-3.5">
      <p className="font-read text-[19px] leading-[1.55] break-words">
        {original.slice(0, item.start)}
        <mark className="bg-transparent font-semibold text-inherit underline decoration-foreground decoration-2 underline-offset-[5px]">
          {original.slice(item.start, item.end)}
        </mark>
        {original.slice(item.end)}
      </p>
      {translation.trim() !== '' && (
        <p className="mt-1 font-read text-[15px] leading-normal break-words text-muted-foreground italic">
          {translation}
        </p>
      )}
    </div>
  );
}

function Suggestion({ children, action, onClick }: { children: ReactNode; action: string; onClick: () => void }) {
  return (
    <div className="mt-3 flex items-center justify-between gap-3 rounded-[10px] border border-dashed border-border py-2 pr-2 pl-3 text-sm max-desk:flex-col max-desk:items-stretch max-desk:pl-2">
      <span>{children}</span>
      <Button type="button" variant="outline" className="max-desk:h-11" onClick={onClick}>
        {action}
      </Button>
    </div>
  );
}

export function WordCard({
  item,
  term,
  status,
  baseTerm,
  meaning,
  position,
  total,
  headingRef,
  groupRef,
  onChoose,
  onGroup,
  onSuggestedBase,
  onMeaning,
  onMove,
}: {
  item: TriageItem;
  // A palavra mostrada; difere da do item quando a base tomou o lugar da forma.
  term: string;
  status: WordStatus;
  baseTerm: string | null;
  meaning: string;
  position: number;
  total: number;
  headingRef: Ref<HTMLHeadingElement>;
  groupRef: Ref<HTMLButtonElement>;
  onChoose: (status: WordStatus) => void;
  onGroup: () => void;
  onSuggestedBase: (base: string) => void;
  onMeaning: (value: string) => void;
  onMove: (delta: -1 | 1) => void;
}) {
  // As sugestões são sobre a palavra do item, e só enquanto ela espera a decisão.
  const suggest = status === 'new' && term === item.term;
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card desk:p-6">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-muted-foreground">
          {position} / {total}
        </span>
        <span className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold">
          {WORD_STATUS_NAMES[status]}
        </span>
      </div>
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="mt-3 mb-0.5 font-read text-[48px] leading-[1.1] font-medium tracking-[-0.02em] break-words outline-none"
      >
        {term}
      </h2>
      <p className="font-mono text-xs text-muted-foreground">
        {item.times} {item.times === 1 ? 'vez' : 'vezes'} neste texto
        {baseTerm !== null && ` · forma de “${baseTerm}”`}
      </p>
      <Sentence item={item} />
      {suggest && item.suggestIgnore && (
        <Suggestion action="Ignorar" onClick={() => onChoose('ignored')}>
          Parece nome próprio. Sugestão: ignorar.
        </Suggestion>
      )}
      {suggest && !item.suggestIgnore && item.suggestBase !== null && (
        <Suggestion
          action={`Agrupar com “${item.suggestBase}”`}
          onClick={() => onSuggestedBase(item.suggestBase ?? '')}
        >
          Parece forma de “{item.suggestBase}”. Sugestão: agrupar.
        </Suggestion>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2 desk:grid-cols-4">
        {CHOICES.map((choice) => (
          <Button
            key={choice.status}
            type="button"
            variant="outline"
            aria-pressed={status === choice.status}
            aria-keyshortcuts={choice.key}
            className={actionClass}
            onClick={() => onChoose(choice.status)}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {status === choice.status && <Check aria-hidden />}
              {choice.label}
            </span>
            <Kbd aria-hidden className="uppercase max-desk:hidden">
              {choice.key}
            </Kbd>
          </Button>
        ))}
        <Button
          ref={groupRef}
          type="button"
          variant="outline"
          aria-keyshortcuts="g"
          aria-haspopup="dialog"
          className={actionClass}
          onClick={onGroup}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Merge aria-hidden />
            Agrupar
          </span>
          <Kbd aria-hidden className="uppercase max-desk:hidden">
            g
          </Kbd>
        </Button>
      </div>
      <MeaningField
        term={term}
        value={meaning}
        onSave={onMeaning}
        maxLength={MEANING_MAX}
        label="Significado curto (opcional)"
        placeholder="Significado curto (opcional)"
        className="mt-3.5 font-sans text-[15px]"
      />
      <div className={cn('mt-3.5 flex items-center justify-between gap-2.5 text-[12.5px] text-muted-foreground')}>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Palavra anterior"
          className="max-desk:size-11"
          onClick={() => onMove(-1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <span className="max-desk:hidden">
          <KbdGroup>
            <Kbd>←</Kbd>
            <Kbd>→</Kbd>
          </KbdGroup>{' '}
          mudam de palavra
        </span>
        <span className="font-mono desk:hidden">
          {position} / {total}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Próxima palavra"
          className="max-desk:size-11"
          onClick={() => onMove(1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}
