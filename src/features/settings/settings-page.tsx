import { useSuspenseQuery } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { GOAL_MAX, GOAL_MIN, GOAL_STEP, isLanguage, LANGUAGES, type Language } from '@/domain/settings';
import { NumberStepper } from '@/shared/components/number-stepper';
import { SelectFallback, useIsClient } from '@/shared/components/select-fallback';
import { setTheme, type Theme } from '@/shared/lib/theme';
import { Button } from '@/shared/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { LANGUAGE_LABELS } from './languages';
import { settingsQueryOptions } from './queries';
import { SavedNotice } from './saved-notice';
import { RowHint, RowTitle, SettingsRow, SettingsSection } from './settings-layout';
import { useSettingsSave } from './use-settings-save';

const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];
const LANGUAGE_ITEMS = LANGUAGES.map((value) => ({ value, label: LANGUAGE_LABELS[value] }));

function LanguageSelect({
  label,
  value,
  blocked,
  onChange,
}: {
  label: string;
  value: Language;
  // O idioma do outro campo: a opção fica desabilitada (texto e tradução não podem ser iguais).
  blocked: Language;
  onChange: (language: Language) => void;
}) {
  const isClient = useIsClient();
  if (!isClient) return <SelectFallback label={LANGUAGE_LABELS[value]} ariaLabel={label} />;
  return (
    <Select
      value={value}
      items={LANGUAGE_ITEMS}
      onValueChange={(next) => {
        if (isLanguage(next) && next !== value) onChange(next);
      }}
    >
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        {LANGUAGE_ITEMS.map((item) => (
          <SelectItem key={item.value} value={item.value} disabled={item.value === blocked}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type SettingsPageProps = {
  email: string;
  initialTheme: Theme;
  // Encerrar a sessão é da feature de auth: a rota entrega a função (uma feature não importa outra).
  onSignOut: () => Promise<void>;
};

export function SettingsPage({ email, initialTheme, onSignOut }: SettingsPageProps) {
  const { data } = useSuspenseQuery(settingsQueryOptions());
  const save = useSettingsSave();
  const [theme, setThemeState] = useState(initialTheme);

  // O valor pendente vale mais que o do servidor: um refetch não pode desfazer o que ainda não foi enviado.
  const settings = { ...data, ...save.unsaved };
  // Os dois idiomas vão sempre juntos, como estão na tela: com a tela desatualizada (outra aba mudou o par), enviar
  // só o campo tocado montaria um par que o servidor recusa (texto = tradução) e a última escolha não valeria.

  async function signOut() {
    await save.flush();
    await onSignOut();
  }

  function changeTheme(next: Theme) {
    setTheme(next);
    setThemeState(next);
    save.showSaved();
  }

  return (
    <div className="grid gap-3.5">
      <div className="mt-1.5 mb-3 flex items-center justify-between gap-4 desk:mt-0 desk:mb-[18px] desk:items-end">
        <h1 className="t-display tracking-[-0.02em]! text-[32px]/[1.1]! desk:text-[40px]/[1.05]!">Ajustes</h1>
        <SavedNotice visible={save.savedVisible} />
      </div>

      <div className="grid max-w-[640px] gap-3.5">
        {save.status === 'failed' && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[color-mix(in_oklab,var(--destructive)_40%,var(--border))] bg-card py-2 pr-2 pl-3.5 text-[13px] font-medium text-destructive"
          >
            Não foi possível salvar
            <Button variant="outline" size="sm" onClick={save.retry}>
              Tentar de novo
            </Button>
          </div>
        )}

        <SettingsSection title="Estudo">
          <SettingsRow
            control={
              <LanguageSelect
                label="Idioma dos textos"
                value={settings.defaultTextLanguage}
                blocked={settings.defaultTranslationLanguage}
                onChange={(defaultTextLanguage) =>
                  save.change({
                    defaultTextLanguage,
                    defaultTranslationLanguage: settings.defaultTranslationLanguage,
                  })
                }
              />
            }
          >
            <RowTitle>Idioma dos textos</RowTitle>
            <RowHint>Padrão ao cadastrar um texto novo.</RowHint>
          </SettingsRow>
          <SettingsRow
            control={
              <LanguageSelect
                label="Idioma da tradução"
                value={settings.defaultTranslationLanguage}
                blocked={settings.defaultTextLanguage}
                onChange={(defaultTranslationLanguage) =>
                  save.change({
                    defaultTextLanguage: settings.defaultTextLanguage,
                    defaultTranslationLanguage,
                  })
                }
              />
            }
          >
            <RowTitle>
              <span className="desk:hidden">Tradução</span>
              <span className="hidden desk:inline">Idioma da tradução</span>
            </RowTitle>
            <RowHint>Em que língua você escreve as traduções.</RowHint>
          </SettingsRow>
          <SettingsRow
            control={
              <NumberStepper
                label="Meta diária"
                value={settings.dailyGoalMinutes}
                min={GOAL_MIN}
                max={GOAL_MAX}
                step={GOAL_STEP}
                format={(minutes) => `${minutes} min`}
                onChange={(minutes) => save.change({ dailyGoalMinutes: minutes })}
              />
            }
          >
            <RowTitle>Meta diária</RowTitle>
            <RowHint>Tempo de estudo para contar o dia.</RowHint>
          </SettingsRow>
        </SettingsSection>

        <SettingsSection title="Aparência">
          <SettingsRow
            textOnlyOnDesktop
            control={
              <ToggleGroup
                aria-label="Tema"
                value={[theme]}
                onValueChange={(value) => {
                  const next = THEME_OPTIONS.find((option) => option.value === value[0]);
                  if (next) changeTheme(next.value);
                }}
                className="w-full desk:w-auto [&>*]:flex-1 desk:[&>*]:flex-none"
              >
                {THEME_OPTIONS.map((option) => (
                  <ToggleGroupItem key={option.value} value={option.value}>
                    {option.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            }
          >
            <RowTitle>Tema</RowTitle>
            <RowHint>Sistema segue o seu aparelho.</RowHint>
          </SettingsRow>
        </SettingsSection>

        <SettingsSection title="Conta">
          <SettingsRow>
            <span className="text-sm font-semibold desk:order-2 desk:text-[13px] desk:font-normal desk:text-muted-foreground">
              {email}
            </span>
            <b className="hidden text-[14.5px] font-semibold desk:order-1 desk:block">E-mail</b>
          </SettingsRow>
          <SettingsRow
            textOnlyOnDesktop
            control={
              <Button variant="destructive" size="sm" onClick={signOut} className="px-0 desk:px-2.5">
                <LogOut />
                Sair
              </Button>
            }
          >
            <b className="hidden text-[14.5px] font-semibold desk:block">Sair</b>
            <RowHint>Encerra a sessão neste aparelho.</RowHint>
          </SettingsRow>
        </SettingsSection>
      </div>
    </div>
  );
}
