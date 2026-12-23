import { eq } from 'drizzle-orm';
import { isPlaybackRate } from '@/domain/practice';
import { DEFAULT_SETTINGS, isLanguage, isNewCardOrder, languagesConflict, type Settings } from '@/domain/settings';
import { isTimezone } from '@/domain/timezones';
import { newId } from '@/shared/lib/id';
import type { Db } from '../db/client';
import { dailyGoalChange, userSettings } from '../db/schema';

// O teste usa a conexão da transação; o app, o pool. Os dois têm a mesma interface de consulta.
type Executor = Pick<Db, 'select' | 'insert' | 'update' | 'transaction'>;

// `| undefined`: o Zod aceita a chave presente com `undefined`, que não pode apagar o valor gravado.
export type SettingsPatch = { [K in keyof Settings]?: Settings[K] | undefined };

export type SaveSettingsResult = { status: 'saved'; settings: Settings } | { status: 'languages-conflict' };

// Só desfaz a transação (inclusive a linha vazia criada para a trava); nunca sai de `saveSettings`.
class LanguagesConflict extends Error {}

type Row = typeof userSettings.$inferSelect;

function toSettings(row: Row): Settings {
  // O banco só guarda o que passou pelo Zod; a lista fixa protege contra linha editada à mão.
  if (!isLanguage(row.defaultTextLanguage) || !isLanguage(row.defaultTranslationLanguage)) {
    throw new Error('Idioma desconhecido em user_settings');
  }
  if (!isPlaybackRate(row.defaultPlaybackRate)) throw new Error('Velocidade desconhecida em user_settings');
  if (!isTimezone(row.timezone)) throw new Error('Fuso desconhecido em user_settings');
  if (!isNewCardOrder(row.newCardOrder)) throw new Error('Ordem dos novos desconhecida em user_settings');
  return {
    defaultTextLanguage: row.defaultTextLanguage,
    defaultTranslationLanguage: row.defaultTranslationLanguage,
    dailyGoalMinutes: row.dailyGoalMinutes,
    markOffsetMs: row.markOffsetMs,
    defaultPlaybackRate: row.defaultPlaybackRate,
    timezone: row.timezone,
    newCardsPerDay: row.newCardsPerDay,
    reviewsPerDay: row.reviewsPerDay,
    newCardOrder: row.newCardOrder,
    listeningCards: row.listeningCards,
    readingCards: row.readingCards,
  };
}

export async function readSettings(db: Executor, userId: string): Promise<Settings> {
  const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
  return row ? toSettings(row) : DEFAULT_SETTINGS;
}

// Garante a linha e a trava (FOR UPDATE) antes de ler o valor anterior: duas gravações simultâneas, inclusive a
// primeira (sem linha), se enfileiram e cada uma enxerga a anterior. Assim nenhum campo se perde, idiomas iguais
// não passam por corrida e a mudança de meta é registrada uma vez só.
export async function saveSettings(db: Executor, userId: string, patch: SettingsPatch): Promise<SaveSettingsResult> {
  try {
    return await writeSettings(db, userId, patch);
  } catch (error) {
    if (error instanceof LanguagesConflict) return { status: 'languages-conflict' };
    throw error;
  }
}

async function writeSettings(db: Executor, userId: string, patch: SettingsPatch): Promise<SaveSettingsResult> {
  return db.transaction(async (tx) => {
    await tx.insert(userSettings).values({ userId }).onConflictDoNothing();
    const [current] = await tx.select().from(userSettings).where(eq(userSettings.userId, userId)).for('update');
    if (!current) throw new Error('user_settings sumiu durante a transação');
    const before = toSettings(current);
    const next: Settings = {
      defaultTextLanguage: patch.defaultTextLanguage ?? before.defaultTextLanguage,
      defaultTranslationLanguage: patch.defaultTranslationLanguage ?? before.defaultTranslationLanguage,
      dailyGoalMinutes: patch.dailyGoalMinutes ?? before.dailyGoalMinutes,
      markOffsetMs: patch.markOffsetMs ?? before.markOffsetMs,
      defaultPlaybackRate: patch.defaultPlaybackRate ?? before.defaultPlaybackRate,
      timezone: patch.timezone ?? before.timezone,
      newCardsPerDay: patch.newCardsPerDay ?? before.newCardsPerDay,
      reviewsPerDay: patch.reviewsPerDay ?? before.reviewsPerDay,
      newCardOrder: patch.newCardOrder ?? before.newCardOrder,
      listeningCards: patch.listeningCards ?? before.listeningCards,
      readingCards: patch.readingCards ?? before.readingCards,
    };
    // O último tipo ligado não desliga (D9): os tipos ficam como estavam e o resto é salvo. Quem pediu recebe o que vale.
    // Recusar faria a fila de salvamento repetir o mesmo patch.
    if (!next.listeningCards && !next.readingCards) {
      next.listeningCards = before.listeningCards;
      next.readingCards = before.readingCards;
    }
    if (languagesConflict(next)) throw new LanguagesConflict();

    const [updated] = await tx.update(userSettings).set(next).where(eq(userSettings.userId, userId)).returning();
    if (!updated) throw new Error('user_settings sumiu durante a transação');
    if (next.dailyGoalMinutes !== before.dailyGoalMinutes) {
      await tx.insert(dailyGoalChange).values({
        id: newId(),
        userId,
        fromMinutes: before.dailyGoalMinutes,
        toMinutes: next.dailyGoalMinutes,
      });
    }
    return { status: 'saved', settings: toSettings(updated) };
  });
}
