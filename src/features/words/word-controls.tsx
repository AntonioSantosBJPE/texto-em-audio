import { ChevronDown } from 'lucide-react';
import type { Language } from '@/domain/settings';
import type { WordStatus } from '@/domain/words/count';
import { CHIP, CHIP_ON, COUNT_ON, FOREGROUND_COLOR } from '@/shared/components/filter-chip';
import { LANGUAGE_LABELS } from '@/shared/lib/language-labels';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { ORDER_LABELS } from './labels';
import { WORD_ORDERS, type WordOrder } from './search';

const STATUS_CHIPS: readonly { status: WordStatus; label: string }[] = [
  { status: 'new', label: 'Novas' },
  { status: 'learning', label: 'Aprendendo' },
  { status: 'known', label: 'Conhecidas' },
  { status: 'ignored', label: 'Ignoradas' },
];

export function StatusFilter({
  status,
  counts,
  onChange,
}: {
  status: WordStatus | null;
  counts: Record<WordStatus, number> & { all: number };
  onChange: (status: WordStatus | null) => void;
}) {
  const chips = [
    { status: null, label: 'Todas', total: counts.all },
    ...STATUS_CHIPS.map((chip) => ({ ...chip, total: counts[chip.status] })),
  ];
  return (
    <div className="flex flex-wrap gap-1.5 max-desk:gap-y-4 max-desk:py-1">
      {chips.map((chip) => {
        const on = status === chip.status;
        return (
          <button
            key={chip.label}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? null : chip.status)}
            className={cn(CHIP, FOREGROUND_COLOR, on && CHIP_ON)}
          >
            <span className="inline-flex items-baseline gap-[7px]">
              {chip.label} <b className={cn('font-mono text-[11.5px] font-semibold', on && COUNT_ON)}>{chip.total}</b>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const SELECT = cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'max-desk:min-h-11');

// Uma escolha entre poucas, num menu.
function Choice<T extends string>({
  label,
  name,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={name} className={cn(SELECT, className)}>
        {label}
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-[min(20rem,var(--available-height))]">
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function WordMenus({
  tag,
  tags,
  language,
  languages,
  order,
  onTag,
  onLanguage,
  onOrder,
}: {
  tag: string | null;
  tags: readonly string[];
  language: Language;
  languages: readonly Language[];
  order: WordOrder;
  onTag: (tag: string | null) => void;
  onLanguage: (language: Language) => void;
  onOrder: (order: WordOrder) => void;
}) {
  const current = tag !== null && tags.includes(tag) ? tag : '';
  const orders = WORD_ORDERS.map((value) => ({ value, label: ORDER_LABELS[value] }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {tags.length > 0 && (
        <Choice
          name={`Tag: ${current || 'todas'}`}
          label={`Tag: ${current || 'todas'}`}
          value={current}
          options={[{ value: '', label: 'todas' }, ...tags.map((value) => ({ value, label: value }))]}
          onChange={(value) => onTag(value || null)}
        />
      )}
      {languages.length > 1 && (
        <Choice
          name={`Idioma: ${LANGUAGE_LABELS[language]}`}
          label={LANGUAGE_LABELS[language]}
          value={language}
          options={languages.map((value) => ({ value, label: LANGUAGE_LABELS[value] }))}
          onChange={onLanguage}
          className="desk:ml-auto"
        />
      )}
      <Choice
        name={`Ordem: ${ORDER_LABELS[order].toLowerCase()}`}
        label={`Ordem: ${ORDER_LABELS[order].toLowerCase()}`}
        value={order}
        options={orders}
        onChange={onOrder}
        className="desk:hidden"
      />
      <div className="basis-full max-desk:hidden">
        <ToggleGroup
          aria-label="Ordem"
          value={[order]}
          // Um sempre marcado: desmarcar o atual não faz nada.
          onValueChange={(next) => {
            const picked = next[0] as WordOrder | undefined;
            if (picked !== undefined) onOrder(picked);
          }}
        >
          {orders.map((option) => (
            <ToggleGroupItem key={option.value} value={option.value}>
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  );
}
