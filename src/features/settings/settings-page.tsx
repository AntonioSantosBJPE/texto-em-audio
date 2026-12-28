import { useSuspenseQuery } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { formatRate, PLAYBACK_RATES } from '@/domain/practice';
import {
  GOAL_MAX,
  GOAL_MIN,
  GOAL_STEP,
  isNewCardOrder,
  MARK_OFFSET_MAX,
  MARK_OFFSET_MIN,
  MARK_OFFSET_STEP,
  NEW_CARDS_MAX,
  NEW_CARDS_MIN,
  NEW_CARDS_STEP,
  REVIEWS_MAX,
  REVIEWS_MIN,
  REVIEWS_STEP,
} from '@/domain/settings';
import { LanguageSelect } from '@/shared/components/language-select';
import { NumberStepper } from '@/shared/components/number-stepper';
import { RetryButton } from '@/shared/components/retry-button';
import { TimezoneSelect } from '@/shared/components/timezone-select';
import { setTheme, type Theme } from '@/shared/lib/theme';
import { Button } from '@/shared/ui/button';
import { Switch } from '@/shared/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { settingsQueryOptions } from './queries';
import { SavedNotice } from './saved-notice';
import { RowHint, RowTitle, SettingsRow, SettingsSection } from './settings-layout';
import { useSettingsSave } from './use-settings-save';

const NEW_CARD_ORDER_LABELS = { mixed: 'Misturados', last: 'No fim' } as const;
const CARD_TYPES = [
  { setting: 'listeningCards', other: 'readingCards', title: 'Escuta', hint: 'Áudio → entender → revelar.' },
  { setting: 'readingCards', other: 'listeningCards', title: 'Leitura', hint: 'Frase → revelar tradução.' },
] as const;

const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];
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

  // O "Tentar de novo" some com o alerta: antes, o foco vai ao controle da primeira mudança que falhou.
  function retry() {
    const [pending] = Object.keys(save.unsaved ?? {});
    document
      .querySelector<HTMLElement>(`[data-setting="${pending}"] button:not(:disabled, [aria-disabled="true"])`)
      ?.focus();
    void save.retry();
  }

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
        <h1 className="t-page">Ajustes</h1>
        <SavedNotice visible={save.savedVisible} />
      </div>

      <div className="grid max-w-[640px] gap-3.5">
        {save.status === 'failed' && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[color-mix(in_oklab,var(--destructive)_40%,var(--border))] bg-card py-2 pr-2 pl-3.5 text-[13px] font-medium text-destructive"
          >
            Não foi possível salvar
            <RetryButton onClick={retry} />
          </div>
        )}

        <SettingsSection title="Estudo">
          {/* Os dois idiomas vão sempre juntos, como estão na tela: com a tela desatualizada (outra aba mudou o par),
              enviar só o campo tocado montaria um par que o servidor recusa (texto = tradução). */}
          <SettingsRow
            setting="defaultTextLanguage"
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
            setting="defaultTranslationLanguage"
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
            setting="dailyGoalMinutes"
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
          <SettingsRow
            setting="markOffsetMs"
            control={
              <NumberStepper
                label="Desconto do toque"
                value={settings.markOffsetMs}
                min={MARK_OFFSET_MIN}
                max={MARK_OFFSET_MAX}
                step={MARK_OFFSET_STEP}
                format={(ms) => `${ms} ms`}
                onChange={(ms) => save.change({ markOffsetMs: ms })}
              />
            }
          >
            <RowTitle>Desconto do toque</RowTitle>
            <RowHint>Quanto cada marca volta, para compensar o atraso do toque.</RowHint>
          </SettingsRow>
          <SettingsRow
            setting="defaultPlaybackRate"
            control={
              <ToggleGroup
                aria-label="Velocidade padrão"
                value={[String(settings.defaultPlaybackRate)]}
                onValueChange={(value) => {
                  // Clicar na velocidade já escolhida a desmarcaria; sempre sobra uma.
                  const next = PLAYBACK_RATES.find((rate) => String(rate) === value[0]);
                  if (next !== undefined) save.change({ defaultPlaybackRate: next });
                }}
                className="w-full desk:w-auto [&>*]:max-desk:min-h-11 [&>*]:flex-1 desk:[&>*]:flex-none"
              >
                {PLAYBACK_RATES.map((rate) => (
                  <ToggleGroupItem key={rate} value={String(rate)}>
                    {formatRate(rate)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            }
          >
            <RowTitle>Velocidade padrão</RowTitle>
            <RowHint>Com que velocidade o Praticar e o Ouvir começam. Mudar no Praticar não muda aqui.</RowHint>
          </SettingsRow>
          <SettingsRow
            setting="timezone"
            control={
              <TimezoneSelect
                label="Fuso horário"
                value={settings.timezone}
                onChange={(timezone) => save.change({ timezone })}
                triggerClassName="w-full desk:w-auto"
              />
            }
          >
            <RowTitle>Fuso horário</RowTitle>
            <RowHint>Em que dia conta o seu estudo.</RowHint>
          </SettingsRow>
        </SettingsSection>

        <SettingsSection title="Cards">
          <SettingsRow
            setting="newCardsPerDay"
            beside
            control={
              <NumberStepper
                label="Novos por dia"
                value={settings.newCardsPerDay}
                min={NEW_CARDS_MIN}
                max={NEW_CARDS_MAX}
                step={NEW_CARDS_STEP}
                onChange={(newCardsPerDay) => save.change({ newCardsPerDay })}
              />
            }
          >
            <RowTitle>Novos por dia</RowTitle>
            <RowHint always>Quantos cards novos entram na revisão.</RowHint>
          </SettingsRow>
          <SettingsRow
            setting="reviewsPerDay"
            beside
            control={
              <NumberStepper
                label="Revisões por dia"
                value={settings.reviewsPerDay}
                min={REVIEWS_MIN}
                max={REVIEWS_MAX}
                step={REVIEWS_STEP}
                onChange={(reviewsPerDay) => save.change({ reviewsPerDay })}
              />
            }
          >
            <RowTitle>Revisões por dia</RowTitle>
            <RowHint always>Teto de revisões vencidas.</RowHint>
          </SettingsRow>
          <SettingsRow
            setting="newCardOrder"
            control={
              // No celular o controle vai para baixo do texto, como no protótipo.
              <div className="w-full desk:w-auto">
                <ToggleGroup
                  aria-label="Novos na sessão"
                  value={[settings.newCardOrder]}
                  onValueChange={([next]) => {
                    if (isNewCardOrder(next)) save.change({ newCardOrder: next });
                  }}
                  className="[&>*]:max-desk:min-h-11"
                >
                  {Object.entries(NEW_CARD_ORDER_LABELS).map(([order, label]) => (
                    <ToggleGroupItem key={order} value={order}>
                      {label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            }
          >
            <RowTitle>Novos na sessão</RowTitle>
            <RowHint always>Quando os novos aparecem.</RowHint>
          </SettingsRow>
        </SettingsSection>

        <SettingsSection title="Tipos de card">
          {CARD_TYPES.map(({ setting, other, title, hint }) => {
            // O último tipo ligado fica travado, com o motivo no lugar do apoio (D9).
            const locked = settings[setting] && !settings[other];
            return (
              <SettingsRow
                key={setting}
                setting={setting}
                beside
                control={
                  <Switch
                    aria-label={title}
                    aria-describedby={`${setting}-hint`}
                    aria-disabled={locked}
                    checked={settings[setting]}
                    // Só o tipo tocado: o outro pode estar desatualizado nesta aba.
                    onCheckedChange={(checked) => save.change({ [setting]: checked })}
                  />
                }
              >
                <RowTitle>{title}</RowTitle>
                <RowHint id={`${setting}-hint`} always>
                  {locked ? 'Pelo menos um tipo precisa ficar ligado.' : hint}
                </RowHint>
              </SettingsRow>
            );
          })}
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
