// Idiomas em BCP 47, de uma lista fixa (arquitetura §2).
export const LANGUAGES = ['en', 'es', 'fr', 'it', 'de', 'pt-BR'] as const;
export type Language = (typeof LANGUAGES)[number];

export const GOAL_MIN = 5;
export const GOAL_MAX = 180;
export const GOAL_STEP = 5;

export type Settings = {
  defaultTextLanguage: Language;
  defaultTranslationLanguage: Language;
  dailyGoalMinutes: number;
};

// Valem enquanto a conta não tem linha em `user_settings`.
export const DEFAULT_SETTINGS: Settings = {
  defaultTextLanguage: 'en',
  defaultTranslationLanguage: 'pt-BR',
  dailyGoalMinutes: 20,
};

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some((language) => language === value);
}

export function isValidGoal(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= GOAL_MIN && minutes <= GOAL_MAX && minutes % GOAL_STEP === 0;
}

export function languagesConflict(settings: Pick<Settings, 'defaultTextLanguage' | 'defaultTranslationLanguage'>) {
  return settings.defaultTextLanguage === settings.defaultTranslationLanguage;
}
