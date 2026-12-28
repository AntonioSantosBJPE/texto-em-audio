// Os 16 marcos (spec 3.2, D10, D11 e D16): o catálogo e as contas puras. A ordem da lista desempata.

export type AchievementCategory = 'texts' | 'listening' | 'words' | 'streak' | 'cards';

// O número de hoje que cada marco persegue (D16); `audioMs` em milissegundos.
export type AchievementMetric = 'texts' | 'listens' | 'audioMs' | 'words' | 'streak' | 'answers' | 'answerDays';

const HOUR_MS = 3_600_000;

const mark = <K extends string>(key: K, category: AchievementCategory, metric: AchievementMetric, target: number) => ({
  key,
  category,
  metric,
  target,
});

export const ACHIEVEMENTS = [
  mark('texts-1', 'texts', 'texts', 1),
  mark('texts-10', 'texts', 'texts', 10),
  mark('texts-50', 'texts', 'texts', 50),
  mark('texts-100', 'texts', 'texts', 100),
  mark('listens-100', 'listening', 'listens', 100),
  mark('hours-10', 'listening', 'audioMs', 10 * HOUR_MS),
  mark('hours-100', 'listening', 'audioMs', 100 * HOUR_MS),
  mark('words-100', 'words', 'words', 100),
  mark('words-500', 'words', 'words', 500),
  mark('words-1000', 'words', 'words', 1000),
  mark('streak-7', 'streak', 'streak', 7),
  mark('streak-30', 'streak', 'streak', 30),
  mark('streak-100', 'streak', 'streak', 100),
  mark('cards-1', 'cards', 'answers', 1),
  mark('cards-500', 'cards', 'answers', 500),
  mark('cards-days-30', 'cards', 'answerDays', 30),
];

export type Achievement = (typeof ACHIEVEMENTS)[number];

export const ACHIEVEMENT_KEYS = ACHIEVEMENTS.map((item) => item.key);

export type AchievementProgress = Record<AchievementMetric, number>;

export type EarnedAchievement = { key: string; day: string; seen: boolean };

export type AchievementsData = { status: 'ok'; earned: EarnedAchievement[]; progress: AchievementProgress };

// Concluídos ao mesmo tempo, como o Progresso conta: o dia em que a contagem chegou a cada total. As mudanças vêm em
// ordem; `day` é o dia no fuso de cada uma.
export function firstDaysDone(
  changes: readonly { from: string; to: string; day: string }[],
  targets: readonly number[],
): Map<number, string> {
  const found = new Map<number, string>();
  let done = 0;
  for (const { from, to, day } of changes) {
    done += Number(to === 'done') - Number(from === 'done');
    if (to === 'done' && targets.includes(done) && !found.has(done)) found.set(done, day);
  }
  return found;
}

// D17: o que falta e está mais perto, em proporção.
export function nextAchievement(
  earned: readonly EarnedAchievement[],
  progress: AchievementProgress,
): Achievement | null {
  const owned = new Set(earned.map((item) => item.key));
  const ratio = (item: Achievement) => Math.min(1, progress[item.metric] / item.target);
  let best: Achievement | null = null;
  for (const item of ACHIEVEMENTS) {
    if (!owned.has(item.key) && (best === null || ratio(item) > ratio(best))) best = item;
  }
  return best;
}

// O de dia mais recente.
export function lastAchievement(earned: readonly EarnedAchievement[]): EarnedAchievement | null {
  const order = (key: string) => ACHIEVEMENT_KEYS.indexOf(key as Achievement['key']);
  let last: EarnedAchievement | null = null;
  for (const item of earned) {
    const newer = last === null || item.day > last.day || (item.day === last.day && order(item.key) < order(last.key));
    if (newer) last = item;
  }
  return last;
}
