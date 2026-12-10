import { isLanguage, LANGUAGES, type Language } from '@/domain/settings';
import { LANGUAGE_LABELS } from '@/shared/lib/language-labels';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { SelectFallback, useIsClient } from './select-fallback';

const LANGUAGE_ITEMS = LANGUAGES.map((value) => ({ value, label: LANGUAGE_LABELS[value] }));

// Seletor de idioma de Ajustes e do cadastro. Texto e tradução não podem ser iguais: a opção do outro campo
// fica desabilitada.
export function LanguageSelect({
  label,
  value,
  blocked,
  onChange,
  triggerClassName,
  align = 'end',
}: {
  label: string;
  value: Language;
  blocked: Language;
  onChange: (language: Language) => void;
  triggerClassName?: string | undefined;
  align?: 'start' | 'center' | 'end';
}) {
  const isClient = useIsClient();
  if (!isClient)
    return <SelectFallback label={LANGUAGE_LABELS[value]} ariaLabel={label} className={triggerClassName} />;
  return (
    <Select
      value={value}
      items={LANGUAGE_ITEMS}
      onValueChange={(next) => {
        if (isLanguage(next) && next !== value) onChange(next);
      }}
    >
      <SelectTrigger aria-label={label} className={triggerClassName}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align={align} alignItemWithTrigger={false}>
        {LANGUAGE_ITEMS.map((item) => (
          <SelectItem key={item.value} value={item.value} disabled={item.value === blocked}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
