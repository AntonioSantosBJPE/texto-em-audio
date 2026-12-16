import { Repeat, Shuffle } from 'lucide-react';
import { type Criterion, type CriterionMode, OUVIR_MAX_TEXTS, type PlayableText } from '@/domain/playlist';
import type { Phase } from '@/domain/texts';
import { CHIP, CHIP_ON, COUNT_ON, PHASE_COLOR } from '@/shared/components/filter-chip';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { TextChooser } from './text-chooser';

// Na ordem do protótipo: as fases de ouvir mais usadas primeiro.
const PHASE_ORDER: readonly Phase[] = ['practicing', 'mastering', 'done', 'unraveling', 'new'];
const MODES: readonly { mode: CriterionMode; label: string }[] = [
  { mode: 'phase', label: 'Por fase' },
  { mode: 'tags', label: 'Por tags' },
  { mode: 'texts', label: 'Escolher textos' },
];

const phaseLabel = (phase: Phase) => (phase === 'done' ? 'Concluídos' : PHASE_INFO[phase].label);

type Props = {
  criterion: Criterion;
  texts: readonly PlayableText[];
  phaseCounts: Record<Phase, number>;
  tagCounts: readonly { tag: string; count: number }[];
  onChange: (criterion: Criterion) => void;
};

// O seletor (Por fase, Por tags, Escolher textos) e o que cada um mostra. Escrever o critério é da tela; aqui só se pede.
export function CriterionPicker({ criterion, texts, phaseCounts, tagCounts, onChange }: Props) {
  const toggle = <T,>(list: readonly T[], value: T) =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  return (
    <div className="grid gap-0">
      <ToggleGroup
        aria-label="Como montar a fila"
        value={[criterion.mode]}
        onValueChange={(value) => {
          const [mode] = value as CriterionMode[];
          if (mode !== undefined && mode !== criterion.mode) onChange({ ...criterion, mode });
        }}
        className="w-full max-w-[420px] p-[3px]"
      >
        {MODES.map(({ mode, label }) => (
          <ToggleGroupItem
            key={mode}
            value={mode}
            className="flex-1 font-sans text-[13px] font-semibold max-desk:min-h-11 desk:py-[7px]"
          >
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {criterion.mode === 'phase' && (
        <div className="mt-3 flex flex-wrap gap-2">
          {PHASE_ORDER.filter((phase) => phaseCounts[phase] > 0).map((phase) => {
            const on = criterion.phases.includes(phase);
            return (
              <button
                key={phase}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ ...criterion, phases: toggle(criterion.phases, phase) })}
                className={cn(CHIP, PHASE_COLOR[phase], on && CHIP_ON)}
              >
                <i aria-hidden className="size-[7px] rounded-full bg-[var(--c)]" />
                <span className="inline-flex items-baseline gap-[7px]">
                  {phaseLabel(phase)}
                  <b className={cn('font-mono text-[11.5px] font-semibold', on && COUNT_ON)}>{phaseCounts[phase]}</b>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {criterion.mode === 'tags' && (
        <div className="mt-3 flex flex-wrap gap-2">
          {tagCounts.map(({ tag, count }) => {
            const on = criterion.tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ ...criterion, tags: toggle(criterion.tags, tag) })}
                className={cn(
                  CHIP,
                  '[--c:var(--foreground)] font-mono text-[12.5px] font-medium before:opacity-55 before:content-["#"]',
                  on && CHIP_ON,
                )}
              >
                <span className="inline-flex items-baseline gap-[7px]">
                  {tag}
                  <b className={cn('font-mono text-[11px] font-medium', on && COUNT_ON)}>{count}</b>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {criterion.mode === 'texts' && (
        <TextChooser
          texts={texts}
          chosen={criterion.numbers}
          onToggle={(number, on) => {
            const numbers = on ? [...criterion.numbers, number] : criterion.numbers.filter((item) => item !== number);
            onChange({ ...criterion, numbers: numbers.slice(0, OUVIR_MAX_TEXTS) });
          }}
        />
      )}
    </div>
  );
}

const TOGGLE =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-card px-3 py-[7px] text-[13px] font-semibold text-muted-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring desk:min-h-0 aria-pressed:border-[color-mix(in_oklab,var(--phase-praticar)_50%,transparent)] aria-pressed:bg-[color-mix(in_oklab,var(--phase-praticar)_10%,transparent)] aria-pressed:text-[color-mix(in_oklab,var(--phase-praticar)_70%,var(--foreground))]';

// Embaralhar e Repetir a fila: botões de ligar e desligar, escritos na URL.
export function PlayOptions({
  shuffle,
  repeat,
  onShuffle,
  onRepeat,
}: {
  shuffle: boolean;
  repeat: boolean;
  onShuffle: () => void;
  onRepeat: () => void;
}) {
  return (
    <div className="mt-3.5 flex flex-wrap gap-2">
      <button type="button" aria-pressed={shuffle} className={TOGGLE} onClick={onShuffle}>
        <Shuffle aria-hidden className="size-4" />
        Embaralhar
      </button>
      <button type="button" aria-pressed={repeat} className={TOGGLE} onClick={onRepeat}>
        <Repeat aria-hidden className="size-4" />
        Repetir a fila
      </button>
    </div>
  );
}
