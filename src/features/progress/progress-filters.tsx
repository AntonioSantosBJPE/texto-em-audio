import { ChevronDown } from 'lucide-react';
import { PERIODS, type Period } from '@/domain/progress/contract';
import { CHIP, CHIP_ON, CHIP_ROW, FOREGROUND_COLOR } from '@/shared/components/filter-chip';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { cn } from '@/shared/lib/utils';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';

const PERIOD_LABEL: Record<Period, string> = { '7d': '7d', '30d': '30d', '90d': '90d', tudo: 'Tudo' };
// D15: quantas tags ficam à vista; o resto vai para "Mais tags".
const VISIBLE_TAGS = 4;

// O menu chega depois: fora da primeira carga da tela.
const loadTagMenu = () => import('./tag-menu');

// O chip já aparece com o menu por chegar; se o pedaço falhar, o clique tenta de novo.
function MoreTags({ tags, onTag }: { tags: readonly string[]; onTag: (tag: string) => void }) {
  const menu = useLazyModule(loadTagMenu);
  if (menu.module !== null) return <menu.module.TagMenu tags={tags} className={CHIP} onTag={onTag} />;
  return (
    <button
      type="button"
      aria-busy={menu.loading || undefined}
      onClick={menu.failed ? menu.load : undefined}
      className={CHIP}
    >
      Mais tags <ChevronDown aria-hidden className="size-3.5" />
    </button>
  );
}

export function PeriodToggle({ period, onPeriod }: { period: Period; onPeriod: (period: Period) => void }) {
  return (
    <ToggleGroup
      aria-label="Período"
      value={[period]}
      // Um sempre marcado: desmarcar o atual não faz nada.
      onValueChange={(next) => {
        const picked = next[0] as Period | undefined;
        if (picked !== undefined) onPeriod(picked);
      }}
      className="max-desk:flex max-desk:w-full"
    >
      {PERIODS.map((value) => (
        <ToggleGroupItem
          key={value}
          value={value}
          className="max-desk:min-h-[38px] max-desk:flex-1 relative after:absolute after:inset-x-0 after:-inset-y-[3px] desk:after:hidden"
        >
          {PERIOD_LABEL[value]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

// No celular a fileira rola de lado: a escolhida entra na vista (D15). Só se move quando a escolha muda de botão.
const showSelected = (chip: HTMLElement | null) => chip?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });

export function TagChips({
  tags,
  selected,
  onTag,
}: {
  tags: readonly { name: string }[];
  selected: string | null;
  onTag: (tag: string | null) => void;
}) {
  const names = tags.map((tag) => tag.name);
  if (names.length === 0 && selected === null) return null;
  const visible = names.slice(0, VISIBLE_TAGS);
  // A escolhida fica sempre à vista.
  if (selected !== null && !visible.includes(selected)) visible.push(selected);
  const rest = names.filter((name) => !visible.includes(name));
  const chip = (tag: string | null, label: string) => (
    <button
      key={label}
      ref={selected === tag ? showSelected : undefined}
      type="button"
      aria-pressed={selected === tag}
      onClick={() => onTag(tag)}
      className={cn(CHIP, FOREGROUND_COLOR, selected === tag && CHIP_ON)}
    >
      {label}
    </button>
  );
  return (
    // No celular a fileira rola de lado; a folga vertical guarda a área de toque de 44px.
    // biome-ignore lint/a11y/useSemanticElements: `fieldset` é de formulário; isto é uma fileira de filtros.
    <div
      role="group"
      aria-label="Tag"
      className={cn(CHIP_ROW, 'items-center desk:mx-0 desk:flex-wrap desk:overflow-visible desk:p-0')}
    >
      {chip(null, 'Geral')}
      {visible.map((name) => chip(name, `#${name}`))}
      {rest.length > 0 && <MoreTags tags={rest} onTag={onTag} />}
    </div>
  );
}
