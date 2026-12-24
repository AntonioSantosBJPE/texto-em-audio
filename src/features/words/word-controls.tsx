import { ChevronDown } from 'lucide-react';
import type { Language } from '@/domain/settings';
import type { WordStatus } from '@/domain/words/count';
import { CHIP, CHIP_ON, COUNT_ON, FOREGROUND_COLOR } from '@/shared/components/filter-chip';
import { LANGUAGE_LABELS } from '@/shared/lib/language-labels';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { ORDER_LABELS } from './labels';
import { WORD_ORDERS, type WordOrder } from './search';
import type { WordMenuProps } from './word-menu';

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

const loadMenu = () => import('./word-menu');

// O gatilho já aparece com o menu por chegar; se o pedaço falhar, o clique tenta de novo.
function Choice<T extends string>({
  onChange,
  className,
  ...props
}: Omit<WordMenuProps, 'value' | 'options' | 'onChange' | 'className'> & {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  const menu = useLazyModule(loadMenu);
  const classes = cn(SELECT, className);
  if (menu.module === null) {
    return (
      <button
        type="button"
        aria-label={props.name}
        aria-busy={menu.loading || undefined}
        className={classes}
        onClick={menu.failed ? menu.load : undefined}
      >
        {props.label}
        <ChevronDown aria-hidden />
      </button>
    );
  }
  return <menu.module.WordMenu {...props} onChange={(next) => onChange(next as T)} className={classes} />;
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
      {(languages.length > 1 || !languages.includes(language)) && (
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
