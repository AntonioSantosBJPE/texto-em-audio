import type { PlaybackRate } from './practice';
import type { NewCardOrder } from './review-queue';
import { DEFAULT_TIMEZONE, type Timezone } from './timezones';

export const LANGUAGES = ['en', 'es', 'fr', 'it', 'de', 'pt-BR'] as const;
export type Language = (typeof LANGUAGES)[number];

export const GOAL_MIN = 5;
export const GOAL_MAX = 180;
export const GOAL_STEP = 5;

// Desconto do toque da marcação (spec 1.5): quanto antes do toque o fim da frase é marcado.
export const MARK_OFFSET_MIN = 0;
export const MARK_OFFSET_MAX = 500;
export const MARK_OFFSET_STEP = 25;
export const MARK_OFFSET_DEFAULT = 150;

// Limites do dia dos cards (spec 2.1c, D10).
export const NEW_CARDS_MIN = 0;
export const NEW_CARDS_MAX = 100;
export const NEW_CARDS_STEP = 5;
export const NEW_CARDS_DEFAULT = 20;
export const REVIEWS_MIN = 25;
export const REVIEWS_MAX = 1000;
export const REVIEWS_STEP = 25;
export const REVIEWS_DEFAULT = 200;

// Novos misturados às revisões ou no fim da sessão (D12).
export const NEW_CARD_ORDERS = ['mixed', 'last'] as const satisfies readonly NewCardOrder[];

export type Settings = {
  defaultTextLanguage: Language;
  defaultTranslationLanguage: Language;
  dailyGoalMinutes: number;
  markOffsetMs: number;
  // Com que velocidade o Praticar abre (D10 da 1.7).
  defaultPlaybackRate: PlaybackRate;
  // Em que fuso cai o dia de estudo (spec 1.9, D9); só os quatro do Brasil.
  timezone: Timezone;
  newCardsPerDay: number;
  reviewsPerDay: number;
  newCardOrder: NewCardOrder;
  // Tipos de card ligados; pelo menos um sempre (D9).
  listeningCards: boolean;
  readingCards: boolean;
};

// Valem enquanto a conta não tem linha em `user_settings`.
export const DEFAULT_SETTINGS: Settings = {
  defaultTextLanguage: 'en',
  defaultTranslationLanguage: 'pt-BR',
  dailyGoalMinutes: 20,
  markOffsetMs: MARK_OFFSET_DEFAULT,
  defaultPlaybackRate: 1,
  timezone: DEFAULT_TIMEZONE,
  newCardsPerDay: NEW_CARDS_DEFAULT,
  reviewsPerDay: REVIEWS_DEFAULT,
  newCardOrder: 'mixed',
  listeningCards: true,
  readingCards: true,
};

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some((language) => language === value);
}

export function isValidGoal(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= GOAL_MIN && minutes <= GOAL_MAX && minutes % GOAL_STEP === 0;
}

export function isValidMarkOffset(ms: number): boolean {
  return Number.isInteger(ms) && ms >= MARK_OFFSET_MIN && ms <= MARK_OFFSET_MAX && ms % MARK_OFFSET_STEP === 0;
}

export function isNewCardOrder(value: unknown): value is NewCardOrder {
  return NEW_CARD_ORDERS.some((order) => order === value);
}

export function languagesConflict(settings: Pick<Settings, 'defaultTextLanguage' | 'defaultTranslationLanguage'>) {
  return settings.defaultTextLanguage === settings.defaultTranslationLanguage;
}
