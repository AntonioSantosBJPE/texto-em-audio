import { ArrowDownUp, ChevronDown, Plus, X } from 'lucide-react';
import { type ListFilters, TEXT_ORDERS, type TextOrder } from '@/domain/text-list';
import { PHASES, type Phase } from '@/domain/texts';
import { CHIP, CHIP_ON, COUNT_ON, FOREGROUND_COLOR, PHASE_COLOR } from '@/shared/components/filter-chip';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';

export const ORDER_LABELS: Record<TextOrder, string> = {
  recent: 'Recentes',
  studied: 'Estudados recentemente',
  easiest: 'Mais fáceis primeiro',
  number: 'Número',
  title: 'Título',
};

export function PhaseFilter({
  phase,
  counts,
  total,
  onChange,
}: {
  phase: Phase | null;
  counts: Record<Phase, number>;
  total: number;
  onChange: (phase: Phase | null) => void;
}) {
  return (
    <>
      <button
        type="button"
        aria-pressed={phase === null}
        onClick={() => onChange(null)}
        className={cn(CHIP, FOREGROUND_COLOR, phase === null && CHIP_ON)}
      >
        <span className="inline-flex items-baseline gap-[7px]">
          Todos <b className={cn('font-mono text-[11.5px] font-semibold', phase === null && COUNT_ON)}>{total}</b>
        </span>
      </button>
      {PHASES.map((item) => {
        const on = phase === item;
        return (
          <button
            key={item}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? null : item)}
            className={cn(CHIP, PHASE_COLOR[item], on && CHIP_ON)}
          >
            <i aria-hidden className="size-[7px] rounded-full bg-[var(--c)]" />
            <span className="inline-flex items-baseline gap-[7px]">
              {PHASE_INFO[item].label}{' '}
              <b className={cn('font-mono text-[11.5px] font-semibold', on && COUNT_ON)}>{counts[item]}</b>
            </span>
          </button>
        );
      })}
    </>
  );
}

export function TagFilter({
  available,
  selected,
  onChange,
}: {
  // Tags dos textos não arquivados.
  available: readonly string[];
  selected: readonly string[];
  onChange: (tags: string[]) => void;
}) {
  const toggle = (name: string, checked: boolean) =>
    onChange(checked ? [...selected, name] : selected.filter((tag) => tag !== name));
  return (
    <>
      {available.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(CHIP, 'border-dashed font-mono text-[12.5px] font-medium')}
            aria-label="Filtrar por tag"
          >
            <Plus aria-hidden className="size-[13px]" />
            tag
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-[min(20rem,var(--available-height))] min-w-[210px]">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Textos com todas as tags</DropdownMenuLabel>
              {available.map((name) => (
                <DropdownMenuCheckboxItem
                  key={name}
                  checked={selected.includes(name)}
                  onCheckedChange={(checked) => toggle(name, checked)}
                >
                  #{name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {selected.map((name) => (
        <button
          key={name}
          type="button"
          aria-label={`Remover a tag ${name}`}
          onClick={() => onChange(selected.filter((tag) => tag !== name))}
          className={cn(CHIP, FOREGROUND_COLOR, CHIP_ON, 'font-mono text-[12.5px] font-medium')}
        >
          #{name}
          <X aria-hidden className="size-[13px]" />
        </button>
      ))}
    </>
  );
}

export function SortMenu({ order, onChange }: { order: ListFilters['order']; onChange: (order: TextOrder) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Ordenar: ${ORDER_LABELS[order]}`}
        className="flex cursor-pointer items-center gap-[5px] rounded-md font-sans text-[12.5px] font-semibold tracking-normal text-muted-foreground normal-case max-desk:min-h-11"
      >
        <ArrowDownUp aria-hidden className="size-3.5" />
        {ORDER_LABELS[order]}
        <ChevronDown aria-hidden className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[150px]">
        <DropdownMenuRadioGroup value={order} onValueChange={(value) => onChange(value as TextOrder)}>
          {TEXT_ORDERS.map((item) => (
            <DropdownMenuRadioItem key={item} value={item} closeOnClick>
              {ORDER_LABELS[item]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
