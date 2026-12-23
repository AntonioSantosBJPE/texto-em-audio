import { z } from 'zod';
import { PLAYBACK_RATES } from '@/domain/practice';
import {
  GOAL_MAX,
  GOAL_MIN,
  GOAL_STEP,
  LANGUAGES,
  MARK_OFFSET_MAX,
  MARK_OFFSET_MIN,
  MARK_OFFSET_STEP,
  NEW_CARD_ORDERS,
  NEW_CARDS_MAX,
  NEW_CARDS_MIN,
  NEW_CARDS_STEP,
  REVIEWS_MAX,
  REVIEWS_MIN,
  REVIEWS_STEP,
} from '@/domain/settings';
import { TIMEZONE_NAMES } from '@/domain/timezones';

const language = z.enum(LANGUAGES);

// O mesmo esquema valida a tela e a server function. O patch leva só os campos alterados.
export const settingsPatch = z
  .strictObject({
    defaultTextLanguage: language,
    defaultTranslationLanguage: language,
    dailyGoalMinutes: z.number().int().min(GOAL_MIN).max(GOAL_MAX).multipleOf(GOAL_STEP),
    defaultPlaybackRate: z.literal(PLAYBACK_RATES),
    timezone: z.enum(TIMEZONE_NAMES),
    markOffsetMs: z.number().int().min(MARK_OFFSET_MIN).max(MARK_OFFSET_MAX).multipleOf(MARK_OFFSET_STEP),
    newCardsPerDay: z.number().int().min(NEW_CARDS_MIN).max(NEW_CARDS_MAX).multipleOf(NEW_CARDS_STEP),
    reviewsPerDay: z.number().int().min(REVIEWS_MIN).max(REVIEWS_MAX).multipleOf(REVIEWS_STEP),
    newCardOrder: z.enum(NEW_CARD_ORDERS),
    listeningCards: z.boolean(),
    readingCards: z.boolean(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Patch vazio' });
export type SettingsPatch = z.infer<typeof settingsPatch>;
