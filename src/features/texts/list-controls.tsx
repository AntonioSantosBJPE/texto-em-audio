import { ArrowDownUp, ChevronDown, Plus, Search, X } from 'lucide-react';
import type { FormEvent, RefObject } from 'react';
import { type ListFilters, TEXT_ORDERS, type TextOrder } from '@/domain/text-list';
import { PHASES, type Phase } from '@/domain/texts';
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

// Classes literais (o Tailwind só gera o que lê no texto); o CSP barra `style=` inline.
const PHASE_COLOR: Record<Phase, string> = {
  new: '[--c:var(--phase-novo)]',
  unraveling: '[--c:var(--phase-desvendar)]',
  practicing: '[--c:var(--phase-praticar)]',
  mastering: '[--c:var(--phase-dominar)]',
  done: '[--c:var(--phase-concluido)]',
};
const FOREGROUND_COLOR = '[--c:var(--foreground)]';

export const ORDER_LABELS: Record<TextOrder, string> = {
  recent: 'Recentes',
  studied: 'Estudados recentemente',
  number: 'Número',
  title: 'Título',
};

// A etiqueta tem 32 px; no celular a área de toque chega a 44 px por uma área invisível (a linha em volta dá o
// espaço, para a rolagem horizontal não cortá-la).
const CHIP =
  "relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-[7px] rounded-full border border-border bg-card px-3 text-[13px] font-semibold whitespace-nowrap text-muted-foreground after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] desk:after:hidden";
const CHIP_ON =
  'border-[color-mix(in_oklab,var(--c)_55%,var(--border))] bg-[color-mix(in_oklab,var(--c)_12%,var(--card))] text-foreground';
// Contagem sobre o fundo tingido: 70% da cor e 30% do texto (design/README.md, Tokens).
const COUNT_ON = 'text-[color-mix(in_oklab,var(--c)_70%,var(--foreground))]';

export function SearchField({
  value,
  inputRef,
  searching,
  onChange,
  onSubmit,
  onClear,
}: {
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  searching: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <search>
      <form
        onSubmit={submit}
        className="flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 text-muted-foreground focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ring desk:h-[42px]"
      >
        <Search aria-hidden className="size-[18px] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label="Buscar textos"
          placeholder="Buscar por título, número ou frase…"
          maxLength={100}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground desk:text-[15px]"
        />
        {searching && (
          <>
            <i
              aria-hidden
              className="size-[15px] shrink-0 animate-spin rounded-full border-2 border-border border-t-foreground motion-reduce:animate-none"
            />
            <span role="status" className="sr-only">
              Buscando…
            </span>
          </>
        )}
        {value !== '' && (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={onClear}
            className="-mr-2 grid size-[30px] shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-muted max-desk:-mr-3 max-desk:size-11"
          >
            <X aria-hidden className="size-[18px]" />
          </button>
        )}
      </form>
    </search>
  );
}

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
