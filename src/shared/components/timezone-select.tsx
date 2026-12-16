import {
  deviceTimezone,
  formatUtcOffset,
  isTimezone,
  TIMEZONES,
  type Timezone,
  timezoneLabel,
  timezoneOffsetMinutes,
} from '@/domain/timezones';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { SelectFallback, useIsClient } from './select-fallback';

// Valor do item "Usar o do aparelho": nunca é um fuso, só leva a escolha ao do aparelho.
const DEVICE = 'device';

// Seletor de fuso de Ajustes (spec 1.9, D9): os quatro do Brasil, no molde do `LanguageSelect`. Aberto, o atalho
// "Usar o do aparelho" aparece no topo só quando o aparelho está em outro fuso da lista.
export function TimezoneSelect({
  label,
  value,
  onChange,
  triggerClassName,
}: {
  label: string;
  value: Timezone;
  onChange: (timezone: Timezone) => void;
  triggerClassName?: string | undefined;
}) {
  const isClient = useIsClient();
  const now = Date.now();
  if (!isClient)
    return <SelectFallback label={timezoneLabel(value, now)} ariaLabel={label} className={triggerClassName} />;

  const device = deviceTimezone();
  const suggestion = device !== null && device !== value ? device : null;
  const items: { value: string; label: string }[] = TIMEZONES.map(({ name }) => ({
    value: name,
    label: timezoneLabel(name, now),
  }));
  const offset = (name: Timezone) => formatUtcOffset(timezoneOffsetMinutes(name, now));

  return (
    <Select<string>
      value={value}
      items={items}
      onValueChange={(next) => {
        const chosen = next === DEVICE ? device : next;
        if (isTimezone(chosen) && chosen !== value) onChange(chosen);
      }}
    >
      <SelectTrigger aria-label={label} className={triggerClassName}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false} className="min-w-[300px]">
        {suggestion !== null && (
          <SelectItem
            value={DEVICE}
            className="mb-1 bg-[color-mix(in_oklab,var(--primary)_9%,transparent)] font-semibold"
          >
            <span className="flex-1">
              Usar o do aparelho: {TIMEZONES.find(({ name }) => name === suggestion)?.city}
            </span>
            <span className="font-mono text-xs font-medium text-muted-foreground">{offset(suggestion)}</span>
          </SelectItem>
        )}
        {TIMEZONES.map(({ name, city }) => (
          <SelectItem key={name} value={name} className="data-selected:font-semibold">
            <span className="flex-1">{city}</span>
            <span className="pr-1 font-mono text-xs font-medium text-muted-foreground">{offset(name)}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
